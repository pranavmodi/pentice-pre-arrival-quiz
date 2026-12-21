import { z } from 'zod'

export const defaultModel = 'gemini-3.1-flash-lite'

export async function callGemini(
  contents: string,
  systemInstruction: string,
  responseJsonSchema: z.core.JSONSchema.JSONSchema,
  signal: AbortSignal,
) {
  const { GoogleGenAI, ThinkingLevel } = await import('@google/genai')
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  const response = await ai.models.generateContent({
    model: process.env.QUIZ_MODEL || defaultModel,
    contents,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      abortSignal: signal,
      httpOptions: { retryOptions: { attempts: 1 } },
      systemInstruction,
      responseMimeType: 'application/json',
      responseJsonSchema,
    },
  })
  return response.text || ''
}

// Also bound providers that ignore the abort signal.
export async function requestJson(
  call: (signal: AbortSignal) => Promise<string>,
  timeout: number,
): Promise<unknown> {
  const signal = AbortSignal.timeout(timeout)
  const deadline = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  )
  const raw = await Promise.race([call(signal), deadline])
  if (typeof raw !== 'string' || raw.length > 64000) throw new SyntaxError('Invalid output size')
  return JSON.parse(raw)
}

export function failureReason(error: unknown) {
  if (error instanceof Error && error.name === 'TimeoutError') return 'timeout'
  if (error instanceof SyntaxError) return 'invalid-json'
  return 'provider'
}
