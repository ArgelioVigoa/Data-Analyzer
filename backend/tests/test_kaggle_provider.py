import json
from pathlib import Path
from types import SimpleNamespace
import pytest
from app.compute.kaggle_provider import KaggleProvider, KaggleProviderError

def test_submit_builds_private_allowlisted_kernel():
    calls=[]
    def fake_run(command,**kwargs):
        calls.append(command)
        folder=Path(kwargs["cwd"])
        metadata=json.loads((folder/"kernel-metadata.json").read_text())
        runner=(folder/"runner.py").read_text()
        assert metadata["is_private"] is True and metadata["enable_internet"] is False
        assert metadata["code_file"] == "runner.py"
        assert '"job_type": "monte_carlo_pi"' in runner
        assert not (folder/"job.json").exists()
        assert "private-token" not in json.dumps(metadata)
        assert kwargs["env"]["KAGGLE_API_TOKEN"]=="private-token"
        return SimpleNamespace(returncode=0,stdout="Kernel pushed",stderr="")
    provider=KaggleProvider(api_token="private-token",username="test-user",command_runner=fake_run)
    result=provider.submit("12345678-abcd","monte_carlo_pi",{"samples":1000,"seed":4})
    assert result["kernel_ref"].startswith("test-user/data-analyzer-")
    assert calls[0][1:4]==["kernels","push","--path"]

def test_status_maps_kaggle_states():
    outputs=iter(["KernelWorkerStatus.RUNNING","KernelWorkerStatus.COMPLETE","KernelWorkerStatus.ERROR"])
    def fake_run(command,**kwargs): return SimpleNamespace(returncode=0,stdout=next(outputs),stderr="")
    provider=KaggleProvider(api_token="token",username="test-user",command_runner=fake_run)
    assert provider.status("test-user/kernel")=="running"
    assert provider.status("test-user/kernel")=="completed"
    assert provider.status("test-user/kernel")=="failed"

def test_cli_errors_redact_token():
    def fake_run(command,**kwargs): return SimpleNamespace(returncode=1,stdout="",stderr="invalid private-token")
    provider=KaggleProvider(api_token="private-token",username="test-user",command_runner=fake_run)
    with pytest.raises(KaggleProviderError) as error: provider.check_connection()
    assert "private-token" not in str(error.value) and "[REDACTED]" in str(error.value)

def test_unsupported_task_is_rejected_before_cli_call():
    def fail(*args,**kwargs): raise AssertionError("CLI should not run")
    provider=KaggleProvider(api_token="token",username="test-user",command_runner=fail)
    with pytest.raises(KaggleProviderError,match="not enabled"):
        provider.submit("job","arbitrary_python",{})
