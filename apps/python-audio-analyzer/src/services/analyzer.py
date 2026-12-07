"""
Audio analysis service integrating YAMNet and audio processing.

YAMNetClassifierとAudioProcessorを統合した音響分析サービス。
音響分析の全体フローを管理し、パフォーマンス測定も行います。
"""

import time
from typing import Any

import structlog
from pydantic import BaseModel, Field

from ..models.yamnet_wrapper import YAMNetManager
from .audio_processor import AudioMetadata, AudioProcessor, ProcessedAudio

logger = structlog.get_logger(__name__)


class ClassificationResult(BaseModel):
    """
    分類結果

    YAMNetによる音響分類の個別結果を表現します。
    """

    label: str = Field(..., description="分類ラベル（日本語）")
    confidence: float = Field(..., description="信頼度（0-1）", ge=0, le=1)


class EnvironmentAnalysis(BaseModel):
    """
    環境分析結果

    音響環境の特徴分析結果を表現します。
    """

    primary_type: str = Field(..., description="主要環境タイプ")
    type_scores: dict[str, float] = Field(..., description="環境タイプ別信頼度")
    description: str | None = Field(None, description="環境の説明")


class AnalysisResult(BaseModel):
    """
    総合分析結果

    音響分析の完全な結果を表現します。
    """

    classifications: list[ClassificationResult] = Field(
        ..., description="分類結果リスト"
    )
    environment: EnvironmentAnalysis = Field(..., description="環境分析結果")
    audio_metadata: AudioMetadata = Field(..., description="音声メタデータ")
    processing_info: dict[str, Any] = Field(..., description="処理情報")
    performance_metrics: dict[str, float] = Field(..., description="パフォーマンス指標")
    timestamp: float = Field(default_factory=time.time, description="分析実行時刻")


class AudioAnalyzer:
    """
    音響分析サービス

    YAMNetとAudioProcessorを統合し、音響分析の全体フローを管理します。
    """

    def __init__(self, yamnet_manager: YAMNetManager):
        """
        AudioAnalyzerを初期化

        Args:
            yamnet_manager: 初期化済みのYAMNetManager
        """
        self.yamnet_manager = yamnet_manager
        self.audio_processor = AudioProcessor()

    async def analyze_audio_from_bytes(
        self, audio_bytes: bytes, filename_hint: str | None = None, top_k: int = 5
    ) -> AnalysisResult:
        """
        バイナリデータから音声を分析

        Args:
            audio_bytes: 音声ファイルのバイナリデータ
            filename_hint: ファイル名のヒント
            top_k: 返却する上位分類結果数

        Returns:
            音響分析結果

        Raises:
            ValueError: 音声データが不正
            RuntimeError: 分析処理に失敗
        """
        logger.info(
            "Starting audio analysis from bytes",
            size_bytes=len(audio_bytes),
            filename_hint=filename_hint,
            top_k=top_k,
        )

        start_time = time.time()

        try:
            processed_audio = await self.audio_processor.process_audio_from_bytes(
                audio_bytes, filename_hint=filename_hint
            )

            result = await self._perform_analysis(processed_audio, top_k)

            processing_time = time.time() - start_time
            result.performance_metrics["total_time"] = processing_time

            logger.info(
                "Audio analysis completed successfully",
                size_bytes=len(audio_bytes),
                processing_time=processing_time,
                classifications_count=len(result.classifications),
            )

            return result

        except Exception as e:
            logger.error("Audio analysis from bytes failed", error=str(e))
            raise RuntimeError(f"Audio analysis failed: {e}") from e

    async def _perform_analysis(
        self, processed_audio: ProcessedAudio, top_k: int
    ) -> AnalysisResult:
        """
        前処理済み音声に対してYAMNet分析を実行

        Args:
            processed_audio: 前処理済み音声データ
            top_k: 返却する上位分類結果数

        Returns:
            音響分析結果

        Raises:
            RuntimeError: YAMNet分析に失敗
        """
        try:
            classifier = self.yamnet_manager.get_classifier()

            yamnet_start = time.time()
            japanese_results, env_scores, primary_env = classifier.classify_audio(
                processed_audio.waveform,
                sample_rate=processed_audio.sample_rate,
                top_k=top_k,
            )
            yamnet_time = time.time() - yamnet_start

            classifications = [
                ClassificationResult(
                    label=str(result["label"]), confidence=float(result["confidence"])
                )
                for result in japanese_results
            ]

            environment = EnvironmentAnalysis(
                primary_type=primary_env,
                type_scores=env_scores,
                description=self._generate_environment_description(
                    primary_env, env_scores
                ),
            )

            performance_metrics = {
                "yamnet_inference_time": yamnet_time,
                "audio_duration": processed_audio.original_metadata.duration,
                "processing_ratio": yamnet_time
                / processed_audio.original_metadata.duration,
            }
            performance_metrics.update(processed_audio.processing_info)

            return AnalysisResult(
                classifications=classifications,
                environment=environment,
                audio_metadata=processed_audio.original_metadata,
                processing_info=processed_audio.processing_info,
                performance_metrics=performance_metrics,
            )

        except Exception as e:
            logger.error("YAMNet analysis failed", error=str(e))
            raise RuntimeError(f"YAMNet analysis failed: {e}") from e

    def _generate_environment_description(
        self, primary_env: str, env_scores: dict[str, float]
    ) -> str:
        """
        環境タイプの説明を生成
        """
        env_descriptions = {
            "urban": "都市環境：交通音や人工的な音が支配的",
            "natural": "自然環境：鳥のさえずりや風音などの自然音が中心",
            "indoor": "屋内環境：人の声や室内活動音が主要",
            "outdoor": "屋外環境：開放的な音響空間での録音",
        }

        base_description = env_descriptions.get(primary_env, f"{primary_env}環境")

        significant_others = [
            env
            for env, score in env_scores.items()
            if env != primary_env and score > 0.2
        ]

        if significant_others:
            others_str = "、".join(significant_others)
            return f"{base_description}（{others_str}の要素も含む）"

        return base_description

    async def health_check(self) -> dict[str, Any]:
        """
        サービスのヘルスチェック
        """
        try:
            self.yamnet_manager.get_classifier()

            health_info = {
                "status": "healthy",
                "yamnet_initialized": True,
                "audio_processor_ready": True,
            }

            logger.info("Health check passed", health_info=health_info)
            return health_info

        except Exception as e:  # noqa: BLE001
            health_info = {
                "status": "unhealthy",
                "error": str(e),
                "yamnet_initialized": False,
                "audio_processor_ready": False,
            }

            logger.error("Health check failed", health_info=health_info)
            return health_info
