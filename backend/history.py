"""History API: list, view and delete saved analysis/benchmark runs."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Path, Query

from backend import db

router = APIRouter(prefix="/api/history", tags=["history"])

RunId = Path(..., ge=1)


@router.get("")
def list_history(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    kind: Literal["analyze", "benchmark"] | None = None,
):
    items, total = db.list_runs(limit, offset, kind)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/{run_id}")
def get_history(run_id: int = RunId):
    run = db.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found")
    return run


@router.delete("/{run_id}", status_code=204)
def delete_history(run_id: int = RunId):
    if not db.delete_run(run_id):
        raise HTTPException(status_code=404, detail="Run not found")
