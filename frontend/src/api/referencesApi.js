import { http } from './axios'

export const referencesApi = {
  async get() {
    const { data } = await http.get('/references')
    return data.data
  },
}
