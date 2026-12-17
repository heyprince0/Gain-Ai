import { NextResponse } from "next/server"
import { extractJsonObject, getGeminiText } from "@/lib/gemini"

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"

const MAX_MEAL_NAME_LENGTH = 60

// Keep the AI's meal name short and on one line; fall back to what the user typed
function cleanMealName(value: unknown): string {
  if (typeof value !== "string") return ""
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").replace(/^["'\s]+|["'\s]+$/g, "").slice(0, MAX_MEAL_NAME_LENGTH).trim()
}

function titleCase(value: string): string {
  return value.trim().toLowerCase().replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY

  if (!apiKey) {
    return NextResponse.json(
      { error: "Gemini API key is not configured" },
      { status: 500 }
    )
  }

  let body: any

  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    )
  }

  const { foodName, quantity, unit } = body

  if (!foodName || quantity === undefined || !unit) {
    return NextResponse.json(
      { error: "Missing required fields: foodName, quantity, unit" },
      { status: 400 }
    )
  }

  const userPrompt = `You are a nutrition analysis AI. The user logged: ${quantity} ${unit} of "${foodName}". If this describes multiple food items (e.g. "milk and protein powder"), split it into separate items. For each item, estimate calories, protein (g), carbs (g), fats (g), and fiber (g) based on the given quantity and unit. Also return a combined total across all items, a health_score from 0-10, and a health_rating of one of: Poor, Average, Good, Excellent.
Also rewrite what the user typed as "meal_name": a short, clean name for the whole meal in English Title Case. Fix spelling mistakes, keep the well-known dish names, and leave out amounts and units. Use at most 40 characters. Examples: "2 roti with daal" -> "Roti with Dal", "chiken biryani" -> "Chicken Biryani", "milk and protien powder" -> "Milk with Protein Powder". Item names follow the same style.
Respond with ONLY valid JSON in this exact shape:
{ "meal_name": string, "items": [{ "name": string, "quantity_label": string, "calories": number, "protein": number, "carbs": number, "fats": number, "fiber": number }], "total": { "calories": number, "protein": number, "carbs": number, "fats": number, "fiber": number }, "health_score": number, "health_rating": string }`

  try {
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: userPrompt,
              },
            ],
          },
        ],
        generationConfig: {
          maxOutputTokens: 12000,
          // Ask Gemini for plain JSON so there is no text around it
          responseMimeType: "application/json",
        },
      }),
    })

    const data = await response.json()

    if (data.error) {
      console.error("Gemini error:", data.error)
      return NextResponse.json(
        { error: data.error.message || "AI analysis failed" },
        { status: 400 }
      )
    }

    const rawText = getGeminiText(data)
    if (!rawText) {
      return NextResponse.json(
        { error: "No response from nutrition analysis" },
        { status: 400 }
      )
    }

    const cleanText = extractJsonObject(rawText)

    let parsed: any
    try {
      if (!cleanText) throw new Error("No JSON object in the answer")
      parsed = JSON.parse(cleanText)
    } catch (parseError) {
      console.error("JSON parse error:", parseError, "Raw text:", rawText)
      return NextResponse.json(
        { error: "Failed to parse nutrition data" },
        { status: 400 }
      )
    }

    // Validate structure
    if (!parsed.items || !Array.isArray(parsed.items) || !parsed.total) {
      return NextResponse.json(
        { error: "Invalid response structure from AI" },
        { status: 400 }
      )
    }

    parsed.meal_name = cleanMealName(parsed.meal_name) || cleanMealName(titleCase(String(foodName)))

    return NextResponse.json(parsed)
  } catch (err) {
    console.error("API error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to analyze meal" },
      { status: 500 }
    )
  }
}
