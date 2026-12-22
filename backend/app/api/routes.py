from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.services import analytics_service, dataset_service, engine_service, evaluation_service

router = APIRouter(prefix="/api", tags=["Dataset"])


class EvaluationRequest(BaseModel):
    filename: str = Field(..., min_length=1, description="CSV filename inside data/predictions/")
    scenario_id: str | None = Field(default=None)
    cutoff_step: int | None = Field(default=None)
    target: str | None = Field(default=None)
    threshold: float = Field(default=0.5, ge=0.0, le=1.0)


def _call_service(handler: Callable[[], Any]) -> Any:
    try:
        return handler()
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


@router.get("/status")
def dataset_status():
    return _call_service(dataset_service.get_dataset_status)


@router.get("/scenarios")
def scenarios():
    return _call_service(dataset_service.get_scenarios)


@router.get("/files")
def files():
    return _call_service(dataset_service.get_file_inventory)


@router.get("/quality")
def quality():
    return _call_service(dataset_service.get_quality_reports)


@router.get("/sensors")
def sensors():
    return _call_service(dataset_service.get_sensor_sources)


@router.get("/checkpoints")
def checkpoints():
    return _call_service(dataset_service.get_checkpoints)


@router.get("/analytics/sensors")
def analytics_sensors(
    scenario_id: str | None = Query(default=None),
    source_id: str | None = Query(default=None),
    cutoff_step: int | None = Query(default=None),
):
    return _call_service(
        lambda: analytics_service.get_sensor_analytics(
            scenario_id=scenario_id,
            source_id=source_id,
            cutoff_step=cutoff_step,
        )
    )


@router.get("/analytics/quality")
def analytics_quality():
    return _call_service(analytics_service.get_quality_analytics)


@router.get("/analytics/availability")
def analytics_availability(
    dataset: str = Query(default="thermal"),
    scenario_id: str | None = Query(default=None),
    source_id: str | None = Query(default=None),
    cutoff_step: int | None = Query(default=None),
):
    return _call_service(
        lambda: analytics_service.get_availability_analytics(
            dataset=dataset,
            scenario_id=scenario_id,
            source_id=source_id,
            cutoff_step=cutoff_step,
        )
    )


@router.get("/engine/forecast")
def engine_forecast(
    scenario: str = Query(...),
    cutoff: int = Query(...),
    layer: str = Query(default="affected"),
):
    return _call_service(
        lambda: engine_service.get_forecast(
            scenario=scenario,
            cutoff=cutoff,
            layer=layer,
        )
    )


@router.get("/engine/trust")
def engine_trust(
    scenario: str = Query(...),
    cutoff: int = Query(...),
):
    return _call_service(
        lambda: engine_service.get_sensor_trust(
            scenario=scenario,
            cutoff=cutoff,
        )
    )


@router.get("/engine/containment")
def engine_containment(
    scenario: str = Query(...),
    strategy: str = Query(default="optimised"),
    units: int = Query(default=6),
):
    return _call_service(
        lambda: engine_service.get_containment_run(
            scenario=scenario,
            strategy=strategy,
            units=units,
        )
    )


@router.get("/engine/validation")
def engine_validation():
    return _call_service(engine_service.get_engine_validation)


@router.get("/evaluation/status")
def evaluation_status():
    return _call_service(evaluation_service.get_evaluation_status)


@router.get("/evaluation/inputs")
def evaluation_inputs():
    return _call_service(evaluation_service.list_prediction_inputs)


@router.post("/evaluation/validate")
def evaluation_validate(payload: EvaluationRequest):
    return _call_service(
        lambda: evaluation_service.validate_prediction_file(
            filename=payload.filename,
            scenario_id=payload.scenario_id,
            cutoff_step=payload.cutoff_step,
            target=payload.target,
        )
    )


@router.post("/evaluation/run")
def evaluation_run(payload: EvaluationRequest):
    return _call_service(
        lambda: evaluation_service.run_evaluation(
            filename=payload.filename,
            scenario_id=payload.scenario_id,
            cutoff_step=payload.cutoff_step,
            target=payload.target,
            threshold=payload.threshold,
        )
    )


@router.get("/evaluation/reports")
def evaluation_reports():
    return _call_service(evaluation_service.list_evaluation_reports)


@router.get("/evaluation/reports/{report_id}")
def evaluation_report_detail(report_id: str):
    return _call_service(lambda: evaluation_service.get_evaluation_report(report_id))