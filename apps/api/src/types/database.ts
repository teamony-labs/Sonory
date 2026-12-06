/**
 * D1 の sound_pins テーブルに保存する AI 分析 JSON の型
 */
export interface SoundPinAiAnalysisJson {
   transcription?: string
   emotion?: string
   topic?: string
   language?: string
   confidence?: number
   summary?: string
   classifications?: string[]
   analyzed_at?: string
}

/**
 * ピン作成時のリポジトリ入力型
 */
export interface SoundPinCreateInput {
   userId: string
   lat: number
   lng: number
   accuracy: number | null
   audioKey: string
   audioDuration: number
   audioFormat: "webm" | "mp3" | "wav"
   weatherTemperature: number | null
   weatherCondition: string | null
   weatherWindSpeed: number | null
   weatherHumidity: number | null
   timeTag: "朝" | "昼" | "夕" | "夜" | null
   aiAnalysisResult: SoundPinAiAnalysisJson | null
   status: "active" | "processing" | "deleted" | "reported"
   title: string | null
   deviceInfo: string | null
}

/**
 * ピン更新時のリポジトリ入力型
 */
export interface SoundPinUpdateInput {
   title?: string | null
   status?: "active" | "processing" | "deleted" | "reported"
   aiAnalysisResult?: SoundPinAiAnalysisJson | null
}
