import { describe, expect, it } from "vitest"
import {
   getOAuthRedirectErrorMessage,
   stripOAuthRedirectError,
} from "./oauthRedirect"

describe("getOAuthRedirectErrorMessage", () => {
   it("エラーが無ければ null", () => {
      expect(getOAuthRedirectErrorMessage("http://localhost:3000/")).toBeNull()
   })

   it("クエリに付いたエラーを拾う", () => {
      expect(
         getOAuthRedirectErrorMessage(
            "http://localhost:3000/?error=server_error",
         ),
      ).toBe("Google アカウントでの認証に失敗しました")
   })

   it("ハッシュに付いたエラーも拾う", () => {
      expect(
         getOAuthRedirectErrorMessage(
            "http://localhost:3000/#error=access_denied&error_description=denied",
         ),
      ).toBe("Google アカウントでの認証に失敗しました")
   })
})

describe("stripOAuthRedirectError", () => {
   it("エラーパラメータだけを取り除く", () => {
      expect(
         stripOAuthRedirectError(
            "http://localhost:3000/?lat=1&error=x&error_code=y&error_description=z",
         ),
      ).toBe("http://localhost:3000/?lat=1")
   })

   it("エラーの入ったハッシュを取り除く", () => {
      expect(
         stripOAuthRedirectError("http://localhost:3000/#error=access_denied"),
      ).toBe("http://localhost:3000/")
   })
})
