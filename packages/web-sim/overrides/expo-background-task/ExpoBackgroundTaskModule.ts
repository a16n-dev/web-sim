import { sessionValue } from 'web-sim/runtime'

type RegisteredTask = { taskName: string; taskType: string; options: Record<string, unknown> }

/** The task manager's registry (expo-task-manager's override keeps it under the same key). */
function registeredTasks(): Map<string, RegisteredTask> {
  return sessionValue('expo-task-manager.tasks', () => new Map<string, RegisteredTask>())
}

/** BackgroundTaskStatus.Available. */
const AVAILABLE = 2

export default {
  async getStatusAsync() {
    return AVAILABLE
  },
  async registerTaskAsync(taskName: string, options: Record<string, unknown> = {}) {
    registeredTasks().set(taskName, { taskName, taskType: 'backgroundTask', options })
  },
  async unregisterTaskAsync(taskName: string) {
    registeredTasks().delete(taskName)
  },
  async triggerTaskWorkerForTestingAsync() {
    return false
  },
  addListener() {
    return { remove() {} }
  },
  removeListeners() {},
}
