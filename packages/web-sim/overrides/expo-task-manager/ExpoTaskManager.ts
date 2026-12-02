import { sessionValue } from 'web-sim/runtime'

export type RegisteredTask = { taskName: string; taskType: string; options: Record<string, unknown> }

/** The tasks the app has registered, shared with the modules that register them (expo-background-task). */
export function registeredTasks(): Map<string, RegisteredTask> {
  return sessionValue('expo-task-manager.tasks', () => new Map<string, RegisteredTask>())
}

/**
 * The native task manager's bookkeeping. The OS never wakes the simulated app in the background, so a registered
 * task is listed but not run.
 */
export default {
  get EVENT_NAME() {
    return 'TaskManager.executeTask'
  },
  addListener() {},
  removeListeners() {},
  async isAvailableAsync() {
    return true
  },
  async isTaskRegisteredAsync(taskName: string) {
    return registeredTasks().has(taskName)
  },
  async getTaskOptionsAsync(taskName: string) {
    return registeredTasks().get(taskName)?.options ?? null
  },
  async getRegisteredTasksAsync() {
    return [...registeredTasks().values()]
  },
  async unregisterTaskAsync(taskName: string) {
    registeredTasks().delete(taskName)
  },
  async unregisterAllTasksAsync() {
    registeredTasks().clear()
  },
  async notifyTaskFinishedAsync() {},
}
