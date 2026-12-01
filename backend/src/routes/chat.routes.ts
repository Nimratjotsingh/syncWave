import { Router } from 'express';
import { chatController } from '../controllers/chat.controller';
import { requireAuth } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  conversationFlagSchema,
  createConversationSchema,
  deleteMessageSchema,
  editMessageSchema,
  forwardMessageSchema,
  markReadSchema,
  messageListSchema,
  pinMessageSchema,
  reactionSchema,
  searchMessagesSchema,
  sendMessageSchema,
  updateGroupSchema,
} from '../validators/chat.validator';

const router = Router();
router.use(requireAuth);

/* conversations */
router.post('/conversations', validateBody(createConversationSchema), asyncHandler(chatController.createConversation));
router.get('/conversations', asyncHandler(chatController.listConversations));
router.get('/conversations/:id', asyncHandler(chatController.getConversation));
router.patch('/conversations/:id', validateBody(updateGroupSchema), asyncHandler(chatController.updateGroup));
router.delete('/conversations/:id', asyncHandler(chatController.deleteForMe));
router.post('/conversations/:id/flag', validateBody(conversationFlagSchema), asyncHandler(chatController.setFlag));
router.get(
  '/conversations/:id/messages',
  validateQuery(messageListSchema),
  asyncHandler(chatController.listMessages),
);
router.post('/conversations/:id/read', validateBody(markReadSchema), asyncHandler(chatController.markRead));
router.post('/conversations/:id/delivered', asyncHandler(chatController.markDelivered));

/* messages */
router.post('/messages', validateBody(sendMessageSchema), asyncHandler(chatController.sendMessage));
router.patch('/messages/:id', validateBody(editMessageSchema), asyncHandler(chatController.editMessage));
router.delete('/messages/:id', validateBody(deleteMessageSchema), asyncHandler(chatController.deleteMessage));
router.post('/messages/:id/reactions', validateBody(reactionSchema), asyncHandler(chatController.react));
router.post('/messages/:id/forward', validateBody(forwardMessageSchema), asyncHandler(chatController.forward));
router.post('/messages/:id/pin', validateBody(pinMessageSchema), asyncHandler(chatController.pin));
router.get('/messages/search', validateQuery(searchMessagesSchema), asyncHandler(chatController.search));

export default router;
