import { NextRequest } from "next/server";
import { postResponse } from "@/lib/post-api";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  return postResponse(searchParams.get("slug"));
}
