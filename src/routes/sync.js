// syncService.js
const axios = require('axios');
const { Database } = require('../db/database.js');
const { TaskService } = require('../services/taskService.js');
const {SyncService}= require('../services/syncService.js');

export function createSyncRouter(db) {
  const express = require('express');
  const { Router } = express;
  const router = Router();
  const taskService = new TaskService(db);
  const syncService = new SyncService(db, taskService);

  // Trigger manual sync
  router.post('/sync', async (req, res) => {
    try {
      // 1. Check connectivity first
      const connected = await syncService.checkConnectivity();
      if (!connected) {
        return res.status(503).json({ error: 'Remote server not reachable' });
      }

      // 2. Call sync orchestration
      const result = await syncService.sync();

      // 3. Return sync result
      res.json(result);
    } catch (error) {
      console.error('Sync error:', error);
      res.status(500).json({ error: 'Failed to sync data' });
    }
  });

  // Check sync status
  router.get('/status', async (req, res) => {
    try {
      // 1. Get pending sync count
      const pending = await db.all("SELECT COUNT(*) as count FROM sync_queue");

      // 2. Get last sync timestamp
      const lastSync = await db.get(
        "SELECT MAX(last_synced_at) as last_synced_at FROM tasks"
      );

      // 3. Check connectivity
      const connected = await syncService.checkConnectivity();

      // 4. Return status summary
      res.json({
        pending: pending[0]?.count || 0,
        lastSyncedAt: lastSync?.last_synced_at || null,
        connected,
      });
    } catch (error) {
      console.error("Status error:", error);
      res.status(500).json({ error: "Failed to fetch sync status" });
    }
  });

  // Batch sync endpoint (for server-side)
  router.post('/batch', async (req, res) => {
    try {
      const { items } = req.body;
      if (!items || !Array.isArray(items)) {
        return res.status(400).json({ error: "Invalid request payload" });
      }

      const response = { success: [], failed: [] };

      for (const item of items) {
        try {
          let serverData = null;

          if (item.operation === 'create') {
            serverData = await taskService.createTask(item.data);
          } else if (item.operation === 'update') {
            serverData = await taskService.updateTask(item.task_id, item.data);
          } else if (item.operation === 'delete') {
            await taskService.deleteTask(item.task_id);
          }

          response.success.push({
            task_id: item.task_id,
            serverData,
          });
        } catch (err) {
          response.failed.push({
            task_id: item.task_id,
            error: err.message || "Unknown error",
          });
        }
      }

      res.json(response);
    } catch (error) {
      console.error("Batch sync error:", error);
      res.status(500).json({ error: "Failed to process batch" });
    }
  });

  // Health check endpoint
  router.get('/health', async (req, res) => {
    res.json({ status: 'ok', timestamp: new Date() });
  });

  return router;
}
