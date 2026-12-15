import { expect, it, vi } from "vitest";
import { fetchOfficialYear } from "../../scripts/krx-calendar.mjs";

it("keeps the calendar session through OTP issuance and the data POST", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      new Response("page", {
        headers: { "Set-Cookie": "JSESSIONID=initial; Path=/; Secure" },
      }),
    )
    .mockResolvedValueOnce(
      new Response("code123", {
        headers: { "Set-Cookie": "JSESSIONID=renewed; Path=/; HttpOnly" },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        block1: [{ calnd_dd: "2026-01-01", holdy_nm: "신정" }],
      }),
    );

  await expect(fetchOfficialYear("2026", request)).resolves.toEqual({
    "20260101": "New Year's Day",
  });
  const [[page], [otp, get], [data, post]] = request.mock.calls;
  expect(String(page)).toMatch(/MKD01100305\.jsp$/);
  expect(String(otp)).toContain("GenerateOTP.jspx");
  expect(get).toMatchObject({
    redirect: "error",
    headers: { Referer: page, Cookie: "JSESSIONID=initial" },
  });
  expect(String(data)).toMatch(/OPN99000001\.jspx$/);
  expect(post).toMatchObject({
    method: "POST",
    redirect: "error",
    headers: { Referer: page, Cookie: "JSESSIONID=renewed" },
  });
  expect(String(post?.body)).toBe("code=code123&search_bas_yy=2026&gridTp=KRX");
});

it("fails closed on an OTP refusal without sending a data request", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response("page"))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  await expect(fetchOfficialYear("2026", request)).rejects.toThrow(
    "OTP returned HTTP 403",
  );
  expect(request).toHaveBeenCalledTimes(2);
});
