const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const { Database } = require('../db/database.js');

 class SyncService {
  constructor(db, taskService, apiUrl = process.env.API_BASE_URL || 'http://localhost:3000/api') {
    this.db = db;
    this.taskService = taskService;
    this.apiUrl = apiUrl|| 'http://localhost:3000/api';
  }
async sync() {
  // 1. Get all items from sync queue
  const items = await this.db.findAll('sync_queue', {});
  if (!items.length) return { success: true, synced: 0, failed: 0 };

  // 2. Group items by batch
  const batchSize = Number(process.env.SYNC_BATCH_SIZE) || 10;
  const batches = [];
  for (let i = 0; i < items.length; i += batchSize) {
    batches.push(items.slice(i, i + batchSize));
  }

  let synced = 0, failed = 0;

  // 3. Process each batch
  for (const batch of batches) {
    try {
      const response = await this.processBatch(batch);

      if (!response || (!response.success && !response.failed)) {
        // If server didn't return expected structure
        console.error('Invalid response from server:', response);
        for (const item of batch) {
          await this.handleSyncError(item, new Error('Invalid server response'));
          failed++;
        }
        continue;
      }

      // Handle server response
      for (const item of response.success || []) {
        await this.updateSyncStatus(item.task_id, 'synced', item.serverData || {});
        synced++;
      }
      for (const item of response.failed || []) {
        await this.handleSyncError(item, new Error(item.error || 'Unknown error'));
        failed++;
      }
    } catch (err) {
      console.error('Batch sync error:', err);
      // If batch fails, mark all as failed
      for (const item of batch) {
        await this.handleSyncError(item, err);
        failed++;
      }
    }
  }

  return { success: failed === 0, synced, failed };
}


  async addToSyncQueue(taskId, operation, data) {
    const item = {
      id: `${taskId}-${Date.now()}`,
      task_id: taskId,
      operation,
      data: JSON.stringify(data),
      retry_count: 0,
      created_at: new Date().toISOString(),
    };

    await this.db.insert('sync_queue', item);
  }

  async processBatch(items) {
  const payload = {
    items: items.map(i => ({
      task_id: i.task_id,
      operation: i.operation,
      data: JSON.parse(i.data),
    })),
  };

  console.log('Sending batch to server:', payload);

  const { data } = await axios.post(`${this.apiUrl}/sync`, payload);
  console.log('Server response:', data);

  return data;
}


  async resolveConflict(localTask, serverTask) {
    if (new Date(localTask.updated_at).getTime() > new Date(serverTask.updated_at).getTime()) {
      return localTask;
    } else {
      return serverTask;
    }
  }

 async updateSyncStatus(taskId, status, serverData = {}) {
  const now = new Date().toISOString();

  const update = {
    sync_status: status,
    updated_at: now,
  };

  if (status === 'synced') {
    update.last_synced_at = now;
    update.server_id = serverData.server_id || `srv_${taskId}`; // fallback if server doesn’t send one
  }

  await this.db.update('tasks', { id: taskId }, update);

  if (status === 'synced') {
    await this.db.delete('sync_queue', { task_id: taskId });
  }
}


  async handleSyncError(item, error) {
    const retryLimit = Number(process.env.SYNC_MAX_RETRIES) || 3;
    const newRetry = item.retry_count + 1;

    if (newRetry >= retryLimit) {
      await this.updateSyncStatus(item.task_id, 'error');
      await this.db.update('sync_queue', { id: item.id }, { error_message: error.message, retry_count: newRetry });
    } else {
      await this.db.update('sync_queue', { id: item.id }, { error_message: error.message, retry_count: newRetry });
    }
  }

  async checkConnectivity() {
    try {
      await axios.get(`${this.apiUrl}/health`, { timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }

  async deleteAllFailedItems() {
    try {
      // Find all failed items
      const failedItems = await this.db.all("SELECT * FROM sync_queue WHERE retry_count >= 3");

      for (const item of failedItems) {
        // Optionally, mark task as error in tasks table
        await this.db.run(
          "UPDATE tasks SET sync_status = 'error' WHERE id = ?",
          [item.task_id]
        );

        // Delete from sync_queue
        await this.db.run(
          "DELETE FROM sync_queue WHERE id = ?",
          [item.id]
        );
      }

      console.log(`${failedItems.length} failed sync items deleted.`);
    } catch (err) {
      console.error("Error deleting failed items:", err);
    }
  }
}



  


module.exports = { SyncService };