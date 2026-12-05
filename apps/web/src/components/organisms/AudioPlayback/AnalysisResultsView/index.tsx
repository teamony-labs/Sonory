"use client"

import type { ReactElement } from "react"
import { ErrorDisplay } from "@/components/atoms/ErrorDisplay"
import { ActionButtons } from "@/components/molecules/ActionButtons"
import { AudioPlayerSection } from "@/components/molecules/AudioPlayerSection"
import { EnvironmentInfo } from "@/components/molecules/EnvironmentInfo"
import { OtherResultsAccordion } from "@/components/molecules/OtherResultsAccordion"
import { PrimaryResult } from "@/components/molecules/PrimaryResult"
import { SheetHeader } from "@/components/molecules/Sheet"
import type { AnalysisResultsViewProps } from "./types"

/**
 * AI分析結果表示画面コンポーネント
 */
export function AnalysisResultsView({
   audioData,
   results,
   error,
   uploadError,
   pinCreationError,
   backendAnalysisResult,
   onPlacePin,
   onRetry,
   onClose,
   pinCreationStatus = "idle",
   hasPosition,
}: AnalysisResultsViewProps): ReactElement {
   const hasResults = results.length > 0

   return (
      <>
         <SheetHeader
            title={hasResults ? "AI分析結果" : "分析できませんでした"}
            description={
               hasResults
                  ? "音声を分析した結果を表示しています"
                  : "通信環境を確認してもう一度お試しください"
            }
         />

         <div className="space-y-4 px-6">
            <ErrorDisplay
               error={error}
               uploadError={uploadError}
               pinCreationError={pinCreationError}
            />

            {hasResults && results[0] && (
               <div className="space-y-3">
                  <h3 className="font-semibold text-base text-white/80">
                     検出された音
                  </h3>

                  <PrimaryResult result={results[0]} />

                  <OtherResultsAccordion results={results.slice(1, 3)} />
               </div>
            )}

            <EnvironmentInfo environment={backendAnalysisResult?.environment} />

            <AudioPlayerSection audioData={audioData} />

            <div className="flex gap-2.5 pt-1 pb-6">
               <ActionButtons
                  hasResults={hasResults}
                  pinCreationStatus={pinCreationStatus}
                  hasPosition={hasPosition}
                  onPlacePin={onPlacePin}
                  onRetry={onRetry}
                  onClose={onClose}
               />
            </div>
         </div>
      </>
   )
}
