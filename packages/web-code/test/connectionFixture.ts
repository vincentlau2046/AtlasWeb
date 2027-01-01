import type { AtlasConnection } from '@atlasweb/web-connection'

type SessionConnection = Pick<AtlasConnection,
  'listSessions' | 'searchSessions' | 'replaySession' | 'follow'>
type FixtureOverrides = SessionConnection & Partial<AtlasConnection>

export function connectionFixture(overrides: FixtureOverrides): AtlasConnection {
  const unsupported = async (): Promise<never> => { throw new Error('Unexpected fixture write') }
  return {
    listWorkspaces: async () => ({ workspaces: [] }),
    deleteSession: unsupported,
    renameSession: unsupported,
    getSessionModel: async () => ({ model: null, session: null }),
    listPendingAsks: async () => [],
    answerAsk: unsupported,
    fetchProjectTasks: async () => ({ state: 'unavailable' }),
    fetchTaskExecutions: async () => ({ state: 'unavailable' }),
    launchTaskExecution: async () => false,
    fetchPlanArm: async () => ({ status: 'unavailable' }),
    createProjectTask: unsupported,
    updateProjectTask: unsupported,
    getSidebarState: async () => ({ pins: [], groups: [] }),
    setPinned: unsupported,
    createGroup: unsupported,
    renameGroup: unsupported,
    deleteGroup: unsupported,
    setSessionGroup: unsupported,
    close: async () => {},
    ...overrides,
  }
}
