// Gemini can split one answer across several `parts` (and may add "thought"
// parts). Reading only parts[0] cuts JSON answers in half, so always join
// every text part of the first candidate.
export function getGeminiText(data: any): string {
  const parts: any[] = data?.candidates?.[0]?.content?.parts ?? []
  return parts
    .filter((part) => typeof part?.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
}

// Pull the JSON object out of a model answer, ignoring code fences or text around it
export function extractJsonObject(text: string): string | null {
  const clean = text.replace(/```json|```/g, '').trim()
  const start = clean.indexOf('{')
  const end = clean.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  return clean.slice(start, end + 1)
}
