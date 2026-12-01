import type { Request, Response } from '../types/http';
import { authId } from '../middleware/auth';
import { chatService } from '../services/chat.service';

export const chatController = {
  async createConversation(req: Request, res: Response) {
    const body = req.body as
      | { type: 'private'; participantId: string }
      | { type: 'group'; name: string; participantIds: string[]; avatar?: string };
    const data =
      body.type === 'private'
        ? await chatService.findOrCreatePrivate(authId(req), body.participantId)
        : await chatService.createGroup(authId(req), {
            name: body.name,
            participantIds: body.participantIds,
            avatar: body.avatar,
          });
    res.status(201).json({ success: true, data });
  },

  async listConversations(req: Request, res: Response) {
    const archived = req.query.archived === 'true';
    res.json({ success: true, data: { items: await chatService.listConversations(authId(req), { archived }) } });
  },

  async getConversation(req: Request, res: Response) {
    res.json({ success: true, data: await chatService.getConversation(req.params.id, authId(req)) });
  },

  async updateGroup(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.updateGroup(req.params.id, authId(req), req.body),
    });
  },

  async listMessages(req: Request, res: Response) {
    const page = await chatService.listMessages(req.params.id, authId(req), {
      cursor: req.query.cursor as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, data: page });
  },

  async sendMessage(req: Request, res: Response) {
    const dto = await chatService.sendMessage({
      conversationId: req.body.conversationId,
      senderId: authId(req),
      clientId: req.body.clientId,
      messageType: req.body.messageType,
      content: req.body.content,
      mediaUrl: req.body.mediaUrl,
      mediaMeta: req.body.mediaMeta,
      replyToId: req.body.replyToId,
    });
    res.status(201).json({ success: true, data: dto });
  },

  async editMessage(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.editMessage(req.params.id, authId(req), req.body.content),
    });
  },

  async deleteMessage(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.deleteMessage(req.params.id, authId(req), req.body.scope ?? 'me'),
    });
  },

  async react(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.toggleReaction(req.params.id, authId(req), req.body.emoji),
    });
  },

  async markRead(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.markRead(req.params.id, authId(req), req.body.upToMessageId),
    });
  },

  async markDelivered(req: Request, res: Response) {
    res.json({ success: true, data: await chatService.markDelivered(req.params.id, authId(req)) });
  },

  async search(req: Request, res: Response) {
    res.json({
      success: true,
      data: {
        items: await chatService.searchMessages(
          authId(req),
          String(req.query.q ?? ''),
          req.query.conversationId as string | undefined,
        ),
      },
    });
  },

  async forward(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.forwardMessage(req.params.id, authId(req), req.body.conversationIds),
    });
  },

  async pin(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.setPinned(req.params.id, authId(req), Boolean(req.body.pinned)),
    });
  },

  async setFlag(req: Request, res: Response) {
    res.json({
      success: true,
      data: await chatService.setConversationFlag(req.params.id, authId(req), req.body.flag),
    });
  },

  async deleteForMe(req: Request, res: Response) {
    res.json({ success: true, data: await chatService.deleteForMe(req.params.id, authId(req)) });
  },
};
