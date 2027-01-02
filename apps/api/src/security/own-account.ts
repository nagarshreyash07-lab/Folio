import { ForbiddenException } from '@nestjs/common';

/** An administrator never decides on money that is theirs. A second administrator has to. */
export function assertNotOwnAccount(actorUserId: string, ...partyUserIds: (string | null | undefined)[]) {
  if (partyUserIds.includes(actorUserId)) throw new ForbiddenException('This involves your own account. Another administrator has to do it.');
}
