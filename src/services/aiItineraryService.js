import { apiClient, ApiError } from './apiClient.js'
import { apiConfig } from '../shared/config/api.js'
import { validatePlanRequest, normalizeItinerary, inspectItinerary } from '../utils/itineraryConstraints.js'

export function createAiItineraryService(client = apiClient) {
  return {
    async generate(plan, { signal } = {}) {
      const count = validatePlanRequest(plan)
      const data = await client.request('ai/itinerary', {
        method: 'POST', signal, timeoutMs: apiConfig.aiTimeoutMs, json: plan
      })
      try {
        const result = normalizeItinerary(data, plan)
        const validation = inspectItinerary(result, plan)
        if (validation.issues.length) throw new Error('Constraint violation')
        return { ...plan, name: `${plan.destination}${count}日游`, ...result, validation, generation: data.generation }
      } catch {
        throw new ApiError('INVALID_RESPONSE', { message: '模型返回的行程不完整或存在时间、预算冲突，请重新生成。' })
      }
    }
  }
}
export const aiItineraryService = createAiItineraryService()
