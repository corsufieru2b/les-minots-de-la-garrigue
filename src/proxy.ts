import { NextResponse } from "next/server";

/** Adds an indexing directive only to Preview responses. */
export function proxy() {
  const response = NextResponse.next();

  if (process.env.VERCEL_ENV === "preview") {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}
