"""Safe adapter for allow-listed jobs submitted to Kaggle Kernels."""
from __future__ import annotations
import json, os, re, subprocess, tempfile
from pathlib import Path
from typing import Any, Callable
from ..config import settings

class KaggleProviderError(RuntimeError):
    """Sanitized Kaggle CLI or remote execution error."""

KAGGLE_RUNNER = r'''import json, math, random, statistics
from pathlib import Path
base = Path(__file__).resolve().parent
job = json.loads(__JOB_JSON__)
kind, payload = job["job_type"], job["payload"]
if kind == "monte_carlo_pi":
    samples = int(payload.get("samples", 100000))
    if not 1 <= samples <= 2000000: raise ValueError("samples outside allowed range")
    seed = int(payload.get("seed", 42)); rng = random.Random(seed)
    hits = sum(1 for _ in range(samples) if (lambda x,y: x*x+y*y <= 1)(rng.random(),rng.random()))
    fraction = hits / samples
    result = {"task":kind,"samples":samples,"seed":seed,"hits":hits,
      "estimate":4*fraction,"standard_error":4*math.sqrt(fraction*(1-fraction)/samples),
      "absolute_error":abs(4*fraction-math.pi),"reference_value":math.pi,
      "execution_engine":"kaggle-kernel",
      "scientific_note":"Pipeline benchmark only; not a nuclear-physics simulation."}
elif kind == "descriptive_statistics":
    values = payload.get("values")
    if not isinstance(values,list) or not 1 <= len(values) <= 100000: raise ValueError("values outside allowed range")
    data = [float(v) for v in values]
    if not all(math.isfinite(v) for v in data): raise ValueError("values must be finite")
    result = {"task":kind,"count":len(data),"mean":statistics.fmean(data),
      "median":statistics.median(data),"minimum":min(data),"maximum":max(data),
      "sample_standard_deviation":statistics.stdev(data) if len(data)>1 else None,
      "execution_engine":"kaggle-kernel"}
else: raise ValueError("Unsupported allow-listed task")
(base/"result.json").write_text(json.dumps(result,allow_nan=False),encoding="utf-8")
'''

class KaggleProvider:
    """Creates one private Kaggle script kernel per bounded computation job."""
    def __init__(self, *, api_token: str|None=None, username: str|None=None,
                 cli_path: str|None=None, command_runner: Callable[...,Any]=subprocess.run):
        self.api_token = settings.kaggle_api_token if api_token is None else api_token
        self.username = settings.kaggle_username if username is None else username
        self.cli_path = settings.kaggle_cli_path if cli_path is None else cli_path
        self.command_runner = command_runner

    @property
    def configured(self) -> bool:
        return bool(self.api_token and self.username and re.fullmatch(r"[A-Za-z0-9_-]{2,30}",self.username))

    def _run(self,args:list[str],*,cwd:str|None=None,timeout:int=60)->str:
        if not self.configured: raise KaggleProviderError("Kaggle credentials are not configured on the backend.")
        env=os.environ.copy(); env["KAGGLE_API_TOKEN"]=self.api_token; env["KAGGLE_USERNAME"]=self.username
        try:
            completed=self.command_runner([self.cli_path,*args],cwd=cwd,env=env,capture_output=True,text=True,timeout=timeout,check=False)
        except FileNotFoundError as exc:
            raise KaggleProviderError("Kaggle CLI is not installed or its executable path is invalid.") from exc
        except subprocess.TimeoutExpired as exc:
            raise KaggleProviderError("Kaggle CLI command timed out.") from exc
        output="\n".join(x for x in (completed.stdout,completed.stderr) if x)
        if completed.returncode:
            output=output.replace(self.api_token,"[REDACTED]")[-1200:]
            raise KaggleProviderError(f"Kaggle CLI command failed: {output or 'unknown error'}")
        return output

    def check_connection(self)->dict[str,str]:
        self._run(["kernels","list","--mine","--page-size","1","--csv"],timeout=45)
        return {"account":self.username,"connection":"authenticated"}

    def submit(self,job_id:str,job_type:str,payload:dict[str,Any])->dict[str,str]:
        if job_type not in {"monte_carlo_pi","descriptive_statistics"}:
            raise KaggleProviderError("This job type is not enabled for Kaggle execution.")
        slug=f"data-analyzer-{re.sub(r'[^a-z0-9]','',job_id.lower())[:18]}"
        kernel_ref=f"{self.username}/{slug}"
        with tempfile.TemporaryDirectory(prefix="data-analyzer-kaggle-") as folder:
            workdir=Path(folder)
            job_json = json.dumps({"job_type":job_type,"payload":payload},allow_nan=False)
            runner_source = KAGGLE_RUNNER.replace("__JOB_JSON__", repr(job_json))
            (workdir/"runner.py").write_text(runner_source,encoding="utf-8")
            metadata={"id":kernel_ref,"title":f"Data Analyzer job {job_id[:8]}","code_file":"runner.py",
              "language":"python","kernel_type":"script","is_private":True,"enable_gpu":False,
              "enable_internet":False,"dataset_sources":[],"competition_sources":[],"kernel_sources":[],"model_sources":[]}
            (workdir/"kernel-metadata.json").write_text(json.dumps(metadata,indent=2),encoding="utf-8")
            self._run(["kernels","push","--path",str(workdir)],cwd=str(workdir),timeout=settings.kaggle_cli_timeout_seconds)
        return {"kernel_ref":kernel_ref,"status":"queued"}

    def status(self,kernel_ref:str)->str:
        output=self._run(["kernels","status",kernel_ref],timeout=45).lower()
        if any(x in output for x in ("complete","succeeded","success")): return "completed"
        if any(x in output for x in ("error","failed","cancel")): return "failed"
        if "running" in output: return "running"
        if any(x in output for x in ("queued","pending")): return "queued"
        return "unknown"

    def fetch_result(self,kernel_ref:str)->dict[str,Any]:
        with tempfile.TemporaryDirectory(prefix="data-analyzer-kaggle-output-") as folder:
            self._run(["kernels","output",kernel_ref,"--path",folder],timeout=settings.kaggle_cli_timeout_seconds)
            matches=list(Path(folder).rglob("result.json"))
            if len(matches)!=1: raise KaggleProviderError("Kaggle output did not contain exactly one result.json file.")
            path=matches[0]
            if path.stat().st_size>25*1024*1024: raise KaggleProviderError("Kaggle result exceeds the 25 MB response limit.")
            try: result=json.loads(path.read_text(encoding="utf-8"))
            except (OSError,json.JSONDecodeError) as exc: raise KaggleProviderError("Kaggle returned an invalid result.json file.") from exc
            if not isinstance(result,dict): raise KaggleProviderError("Kaggle result must be a JSON object.")
            result["remote_kernel"]=kernel_ref
            return result
