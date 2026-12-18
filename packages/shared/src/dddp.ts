import { z } from 'zod';

export const createDddpFieldNoteSchema = z.object({
  note: z.string().trim().min(3).max(2000),
  visitDate: z.string().date().optional(),
});

export type CreateDddpFieldNoteRequest = z.infer<typeof createDddpFieldNoteSchema>;
