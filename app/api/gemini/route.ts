import { NextResponse } from "next/server"
import { getGeminiText } from "@/lib/gemini"

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"

const MAX_OUTPUT_TOKENS = 12000
// Food and body photos are resized on the client, so a few MB is plenty
const MAX_BODY_BYTES = 8 * 1024 * 1024

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: { message } }, { status })
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY

  if (!apiKey) {
    return errorResponse("Gemini API key is not configured", 500)
  }

  const contentLength = Number(request.headers.get("content-length") || 0)
  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse("The request is too large. Try a smaller photo.", 413)
  }

  let payload: any

  try {
    payload = await request.json()
  } catch {
    return errorResponse("Invalid JSON request body", 400)
  }

  if (!payload || typeof payload !== "object" || !Array.isArray(payload.contents) || payload.contents.length === 0) {
    return errorResponse("Request body must include a non-empty contents array", 400)
  }

  // Only forward the fields the app uses, so this route can't be used to
  // send arbitrary requests to Gemini with the server's key.
  const temperature = payload.generationConfig?.temperature
  const body = {
    contents: payload.contents,
    ...(payload.systemInstruction ? { systemInstruction: payload.systemInstruction } : {}),
    generationConfig: {
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      ...(typeof temperature === "number" ? { temperature: Math.min(Math.max(temperature, 0), 2) } : {}),
    },
  }

  let response: Response
  try {
    response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  } catch (error) {
    console.error("Gemini request failed:", error)
    return errorResponse("Could not reach the AI service. Please try again.", 502)
  }

  const data = await response.json().catch(() => ({
    error: { message: "Gemini returned an invalid response" },
  }))

  // Merge a split answer into a single text part, so every client that reads
  // candidates[0].content.parts[0].text gets the whole answer
  const candidate = data?.candidates?.[0]
  if (candidate?.content?.parts?.length > 1) {
    candidate.content.parts = [{ text: getGeminiText(data) }]
  }

  return NextResponse.json(data, { status: response.status })
}
