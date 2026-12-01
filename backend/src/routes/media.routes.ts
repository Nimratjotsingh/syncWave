import { Router } from 'express';
import { mediaController } from '../controllers/media.controller';
import { requireAuth } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  historySchema,
  playlistCreateSchema,
  playlistTrackSchema,
  youtubeSearchSchema,
} from '../validators/room.validator';

const router = Router();
router.use(requireAuth);

/* YouTube (keyless catalog) */
router.get('/youtube/search', validateQuery(youtubeSearchSchema), asyncHandler(mediaController.youtubeSearch));
router.get('/youtube/trending', asyncHandler(mediaController.youtubeTrending));
router.get('/youtube/video/:id', asyncHandler(mediaController.youtubeVideo));

/* history */
router.get('/history', asyncHandler(mediaController.history));
router.post('/history', validateBody(historySchema), asyncHandler(mediaController.recordHistory));
router.delete('/history', asyncHandler(mediaController.clearHistory));

/* playlists */
router.get('/playlists', asyncHandler(mediaController.playlists));
router.post('/playlists', validateBody(playlistCreateSchema), asyncHandler(mediaController.createPlaylist));
router.get('/playlists/:id', asyncHandler(mediaController.getPlaylist));
router.patch('/playlists/:id', asyncHandler(mediaController.updatePlaylist));
router.delete('/playlists/:id', asyncHandler(mediaController.deletePlaylist));
router.post(
  '/playlists/:id/tracks',
  validateBody(playlistTrackSchema),
  asyncHandler(mediaController.addTrack),
);
router.delete('/playlists/:id/tracks/:index', asyncHandler(mediaController.removeTrack));

export default router;
