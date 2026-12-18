import { expect, test as base } from '@playwright/test'
import { installSupabaseMocks, type SupabaseMockState } from './mockSupabase'

type TestFixtures = {
  supabase: SupabaseMockState
}

export const test = base.extend<TestFixtures>({
  supabase: [
    async ({ page }, use) => {
      const supabase = await installSupabaseMocks(page)
      await use(supabase)
      expect(
        supabase.unexpectedRequests,
        'unexpected external or Supabase requests must stay blocked',
      ).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
