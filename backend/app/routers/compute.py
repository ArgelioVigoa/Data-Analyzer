"""Provider discovery and explicit Kaggle connectivity checks."""
from fastapi import APIRouter, Depends, HTTPException
from ..auth import current_user
from ..config import settings
from ..models import User
from ..compute.kaggle_provider import KaggleProvider, KaggleProviderError

router=APIRouter(prefix=settings.api_prefix+"/compute",tags=["compute-providers"])

@router.get("/providers")
def list_compute_providers(user:User=Depends(current_user)):
    kaggle=KaggleProvider()
    return {"providers":[
      {"id":"local","configured":True,"description":"Existing backend worker"},
      {"id":"kaggle","configured":kaggle.configured,
       "username_configured":bool(settings.kaggle_username),"token_configured":bool(settings.kaggle_api_token),
       "connection_tested":False,"description":"Private Kaggle Kernels submitted on demand",
       "supported_job_types":["monte_carlo_pi","descriptive_statistics"]}
    ]}

@router.post("/providers/kaggle/test")
def test_kaggle_connection(user:User=Depends(current_user)):
    provider=KaggleProvider()
    if not provider.configured:
        raise HTTPException(503,"Configure KAGGLE_USERNAME and KAGGLE_API_TOKEN in the backend environment first.")
    try: return {"ok":True,**provider.check_connection()}
    except KaggleProviderError as exc: raise HTTPException(502,str(exc)) from exc
