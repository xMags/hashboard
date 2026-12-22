import { z } from 'zod';
import { BOARD_ICON_NAMES } from '../board-icons';
import { LABEL_COLORS } from '../labels';

// Request-body schemas, shared by the route handlers (validation) and the
// OpenAPI spec builder (documentation): one source of truth, no drift.

export const Visibility = z.enum(['public', 'link-read', 'link-write', 'private']);

export const BoardIcon = z.enum(BOARD_ICON_NAMES);
export const BoardColor = z.enum(LABEL_COLORS);

export const Register = z.object({
	username: z.string(),
	password: z.string(),
	displayName: z.string().optional(),
	inviteCode: z.string().optional()
});

export const Login = z.object({ username: z.string(), password: z.string() });

export const ChangePassword = z.object({
	currentPassword: z.string(),
	newPassword: z.string()
});

export const SetupCredentials = z.object({ username: z.string(), password: z.string() });

// 'super' is deliberately absent: the superadmin role is bootstrap-assigned
// and can never be granted through the API.
export const SetUserRole = z.object({ role: z.enum(['user', 'admin']) });

export const ResetUserPassword = z.object({ newPassword: z.string() });

export const PatchInstanceSettings = z.object({
	registrationEnabled: z.boolean().optional(),
	inviteOnly: z.boolean().optional()
});

export const CreateInvite = z.object({ expiresAt: z.string().optional() });

export const CreateAgent = z.object({ displayName: z.string() });

export const IssueToken = z.object({
	name: z.string(),
	principalId: z.string().optional(),
	expiresAt: z.string().optional()
});

export const CreateLabel = z.object({ name: z.string(), color: z.string() });
export const PatchLabel = z.object({ name: z.string().optional(), color: z.string().optional() });

export const CreateBoard = z.object({
	name: z.string(),
	description: z.string().optional(),
	icon: BoardIcon.nullable().optional(),
	color: BoardColor.nullable().optional(),
	visibility: Visibility.optional()
});

export const PatchBoard = z.object({
	name: z.string().optional(),
	description: z.string().nullable().optional(),
	icon: BoardIcon.nullable().optional(),
	color: BoardColor.nullable().optional(),
	visibility: Visibility.optional()
});

export const CreateColumn = z.object({ name: z.string() });
export const PatchColumn = z.object({ name: z.string() });

export const MoveColumn = z.object({
	prevId: z.string().nullable().optional(),
	nextId: z.string().nullable().optional()
});

export const CreateCard = z.object({
	title: z.string(),
	columnId: z.string().optional(),
	visibility: Visibility.optional(),
	dueAt: z.string().optional(),
	content: z.string().optional()
});

export const PatchCard = z.object({
	title: z.string().optional(),
	dueAt: z.string().nullable().optional(),
	visibility: Visibility.optional()
});

export const MoveCard = z.object({
	columnId: z.string(),
	prevId: z.string().nullable().optional(),
	nextId: z.string().nullable().optional()
});

export const CreateComment = z.object({ body: z.string() });

export const CreateDoc = z.object({
	title: z.string(),
	boardId: z.string().optional(),
	visibility: Visibility.optional(),
	content: z.string().optional()
});

export const SaveDoc = z.object({
	baseVersion: z.number().int().nonnegative(),
	content: z.string(),
	title: z.string().optional()
});

// Content and title changes go through PUT (versioned); PATCH is metadata.
export const PatchDoc = z.object({ visibility: Visibility });
