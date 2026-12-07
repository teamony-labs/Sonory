"""
API routes for audio analysis service.

音響分析サービスのAPIエンドポイント実装。
POST /analyze/audio/upload、GET /health、バリデーション、エラーハンドリングを提供します。
"""

import time

import structlog
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..services.analyzer import AnalysisResult, AudioAnalyzer

logger = structlog.get_logger(__name__)

# APIルーターを作成
router = APIRouter()


class HealthResponse(BaseModel):
    """
    ヘルスチェックレスポンス

    サービスの健全性情報を表現します。
    """

    status: str = Field(..., description="サービス状態")
    service: str = Field(..., description="サービス名")
    version: str = Field(..., description="バージョン")
    timestamp: float = Field(default_factory=time.time, description="チェック時刻")
    details: dict | None = Field(None, description="詳細情報")


class ErrorResponse(BaseModel):
    """
    エラーレスポンス

    API エラーの詳細を表現します。
    """

    error: str = Field(..., description="エラーコード")
    message: str = Field(..., description="エラーメッセージ")
    details: dict | None = Field(None, description="エラー詳細")
    timestamp: float = Field(default_factory=time.time, description="エラー発生時刻")
    request_id: str | None = Field(None, description="リクエストID")


# 依存関係注入用の関数
def get_audio_analyzer(request: Request) -> AudioAnalyzer:
    """
    AudioAnalyzerインスタンスを取得

    Args:
        request: FastAPIリクエストオブジェクト

    Returns:
        AudioAnalyzerインスタンス

    Raises:
        HTTPException: AudioAnalyzerが初期化されていない場合
    """
    if not hasattr(request.app.state, "audio_analyzer"):
        raise HTTPException(status_code=503, detail="Audio analyzer not initialized")
    analyzer: AudioAnalyzer = request.app.state.audio_analyzer
    return analyzer


@router.post(
    "/analyze/audio/upload",
    response_model=AnalysisResult,
    summary="音響分析実行（ファイルアップロード）",
    description="アップロードされた音声ファイルをYAMNetで分析します",
)
async def analyze_audio_upload(
    file: UploadFile = File(..., description="音声ファイル"),
    top_k: int = Form(default=5, description="返却する上位分類結果数"),
    analyzer: AudioAnalyzer = Depends(get_audio_analyzer),
) -> AnalysisResult:
    """
    アップロードされた音声ファイルを分析

    multipart/form-dataでアップロードされた音声ファイルを
    YAMNetで分析し、日本語カテゴリと環境タイプを返却します。

    Args:
        file: アップロードされた音声ファイル
        top_k: 返却する上位分類結果数
        analyzer: AudioAnalyzerインスタンス（依存性注入）

    Returns:
        音響分析結果

    Raises:
        HTTPException: 分析処理に失敗した場合
    """
    start_time = time.time()
    request_id = f"upload_{int(start_time * 1000)}"

    # バリデーション
    if not 1 <= top_k <= 20:
        raise HTTPException(status_code=400, detail="top_k must be between 1 and 20")

    logger.info(
        "Audio upload analysis request received",
        request_id=request_id,
        filename=file.filename,
        content_type=file.content_type,
        top_k=top_k,
    )

    try:
        # ファイル形式をチェック
        if file.content_type and not any(
            audio_type in file.content_type.lower()
            for audio_type in ["audio/", "video/"]
        ):
            raise ValueError(f"Unsupported file type: {file.content_type}")

        # ファイルサイズチェック（10MB制限）
        MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
        audio_bytes = await file.read()

        if len(audio_bytes) > MAX_FILE_SIZE:
            raise ValueError(
                f"File too large: {len(audio_bytes)} bytes (max: {MAX_FILE_SIZE})"
            )

        if len(audio_bytes) == 0:
            raise ValueError("Empty file uploaded")

        # 音響分析を実行
        result = await analyzer.analyze_audio_from_bytes(
            audio_bytes=audio_bytes, filename_hint=file.filename, top_k=top_k
        )

        processing_time = time.time() - start_time
        logger.info(
            "Audio upload analysis completed successfully",
            request_id=request_id,
            processing_time=processing_time,
            file_size=len(audio_bytes),
            classifications_count=len(result.classifications),
        )

        return result

    except ValueError as e:
        logger.warning("Invalid upload request", request_id=request_id, error=str(e))
        raise HTTPException(status_code=400, detail=f"Invalid upload: {e}")

    except Exception as e:
        logger.error(
            "Audio upload analysis failed", request_id=request_id, error=str(e)
        )
        raise HTTPException(
            status_code=500, detail=f"Upload analysis failed: {e}"
        ) from e


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="ヘルスチェック",
    description="サービスの健全性を確認します",
)
async def health_check(
    request: Request, analyzer: AudioAnalyzer = Depends(get_audio_analyzer)
) -> HealthResponse:
    """
    サービスのヘルスチェック

    YAMNetモデルとAudioProcessorの状態を確認し、
    サービスの健全性情報を返却します。

    Args:
        request: FastAPIリクエストオブジェクト
        analyzer: AudioAnalyzerインスタンス（依存性注入）

    Returns:
        ヘルスチェック結果
    """
    try:
        health_details = await analyzer.health_check()

        return HealthResponse(
            status=health_details["status"],
            service="sonory-audio-analyzer",
            version="0.1.0",
            details=health_details,
        )

    except Exception as e:
        logger.error("Health check failed", error=str(e))

        error_response = HealthResponse(
            status="error",
            service="sonory-audio-analyzer",
            version="0.1.0",
            details={"error": str(e)},
        )

        raise HTTPException(status_code=503, detail=error_response.dict()) from e


# エラーハンドラー（FastAPIアプリに追加される）
async def http_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """
    HTTPExceptionの共通エラーハンドリング

    Args:
        request: FastAPIリクエストオブジェクト
        exc: Exception

    Returns:
        構造化されたエラーレスポンス
    """
    if isinstance(exc, HTTPException):
        status_code = exc.status_code
        detail = exc.detail
        error_code = f"HTTP_{status_code}"
    else:
        status_code = 500
        detail = str(exc)
        error_code = "INTERNAL_ERROR"

    error_response = ErrorResponse(
        error=error_code,
        message=detail,
        details=None,
        request_id=getattr(request.state, "request_id", None),
    )

    logger.error(
        "Exception occurred",
        status_code=status_code,
        detail=detail,
        request_id=error_response.request_id,
        exception_type=type(exc).__name__,
    )

    return JSONResponse(status_code=status_code, content=error_response.dict())
