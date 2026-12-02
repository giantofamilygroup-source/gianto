import type { ArisanDatabase, ArisanMember, ArisanPayment } from '../types.ts';

export function getRoundRecipientId(
  arisan: ArisanDatabase,
  groupId: string,
  putaran: number
): string | undefined {
  const draw = arisan.draws.find((d) => d.groupId === groupId && d.putaran === putaran);
  if (draw?.memberId) return draw.memberId;

  const assigned = arisan.roundRecipients?.find(
    (r) => r.groupId === groupId && r.putaran === putaran
  );
  if (assigned?.memberId) return assigned.memberId;

  const paymentWithReceiver = arisan.payments.find(
    (p) => p.groupId === groupId && p.putaran === putaran && p.penerimaMemberId
  );
  return paymentWithReceiver?.penerimaMemberId;
}

export function getPaymentReceiverId(
  arisan: ArisanDatabase,
  payment: ArisanPayment
): string | undefined {
  return payment.penerimaMemberId || getRoundRecipientId(arisan, payment.groupId, payment.putaran);
}

export interface ReciprocalObligation {
  wajibKembali: number;
  receivedFromRecipient: number;
  returnedToRecipient: number;
  sourceRounds: { putaran: number; nominal: number }[];
}

/**
 * Menghitung kewajiban pengembalian anggota `payerId` kepada `recipientId`
 * pada `putaran` berdasarkan setoran timbal-balik di putaran-putaran sebelumnya (< putaran).
 */
export function getReciprocalObligationForRound(
  arisan: ArisanDatabase,
  groupId: string,
  putaran: number,
  payerId: string,
  recipientId: string | undefined
): ReciprocalObligation {
  if (!recipientId || payerId === recipientId) {
    return {
      wajibKembali: 0,
      receivedFromRecipient: 0,
      returnedToRecipient: 0,
      sourceRounds: [],
    };
  }

  let receivedFromRecipient = 0;
  let returnedToRecipient = 0;
  const sourceRounds: { putaran: number; nominal: number }[] = [];

  for (const p of arisan.payments) {
    if (p.groupId !== groupId || p.putaran >= putaran) continue;
    const recvId = getPaymentReceiverId(arisan, p);
    if (!recvId) continue;

    // Penerima putaran ini (recipientId) pernah menyetor ke payerId saat payerId dapat giliran
    if (p.memberId === recipientId && recvId === payerId) {
      receivedFromRecipient += p.nominal;
      sourceRounds.push({ putaran: p.putaran, nominal: p.nominal });
    }
    // payerId pernah mengembalikan ke recipientId di putaran sebelumnya
    if (p.memberId === payerId && recvId === recipientId) {
      returnedToRecipient += p.nominal;
    }
  }

  sourceRounds.sort((a, b) => a.putaran - b.putaran);
  const wajibKembali = Math.max(0, receivedFromRecipient - returnedToRecipient);

  return {
    wajibKembali,
    receivedFromRecipient,
    returnedToRecipient,
    sourceRounds,
  };
}

export interface MemberPairLedgerRow {
  otherMember: ArisanMember;
  otherGaveToMe: number;
  iGaveToOther: number;
  netDebtToOther: number; // Harus saya kembalikan ke dia
  netOwedByOther: number; // Harus dia kembalikan ke saya
  roundsOtherGave: { putaran: number; nominal: number }[];
  roundsIGave: { putaran: number; nominal: number }[];
}

export interface MemberReciprocalSummary {
  totalDiterima: number;
  totalDisetor: number;
  totalKewajibanBelumKembali: number;
  totalHakBelumKembali: number;
  rows: MemberPairLedgerRow[];
}

export function getMemberReciprocalSummary(
  arisan: ArisanDatabase,
  groupId: string,
  memberId: string,
  members: ArisanMember[]
): MemberReciprocalSummary {
  let totalDiterima = 0;
  let totalDisetor = 0;

  const otherGaveMap = new Map<string, { total: number; rounds: { putaran: number; nominal: number }[] }>();
  const iGaveMap = new Map<string, { total: number; rounds: { putaran: number; nominal: number }[] }>();

  for (const p of arisan.payments) {
    if (p.groupId !== groupId) continue;
    const recvId = getPaymentReceiverId(arisan, p);
    if (p.memberId === memberId) {
      totalDisetor += p.nominal;
      if (recvId && recvId !== memberId) {
        const entry = iGaveMap.get(recvId) ?? { total: 0, rounds: [] };
        entry.total += p.nominal;
        entry.rounds.push({ putaran: p.putaran, nominal: p.nominal });
        iGaveMap.set(recvId, entry);
      }
    } else if (recvId === memberId) {
      totalDiterima += p.nominal;
      const entry = otherGaveMap.get(p.memberId) ?? { total: 0, rounds: [] };
      entry.total += p.nominal;
      entry.rounds.push({ putaran: p.putaran, nominal: p.nominal });
      otherGaveMap.set(p.memberId, entry);
    }
  }

  let totalKewajibanBelumKembali = 0;
  let totalHakBelumKembali = 0;

  const rows: MemberPairLedgerRow[] = members
    .filter((m) => m.id !== memberId)
    .map((otherMember) => {
      const otherGave = otherGaveMap.get(otherMember.id) ?? { total: 0, rounds: [] };
      const iGave = iGaveMap.get(otherMember.id) ?? { total: 0, rounds: [] };
      const netDebtToOther = Math.max(0, otherGave.total - iGave.total);
      const netOwedByOther = Math.max(0, iGave.total - otherGave.total);

      totalKewajibanBelumKembali += netDebtToOther;
      totalHakBelumKembali += netOwedByOther;

      otherGave.rounds.sort((a, b) => a.putaran - b.putaran);
      iGave.rounds.sort((a, b) => a.putaran - b.putaran);

      return {
        otherMember,
        otherGaveToMe: otherGave.total,
        iGaveToOther: iGave.total,
        netDebtToOther,
        netOwedByOther,
        roundsOtherGave: otherGave.rounds,
        roundsIGave: iGave.rounds,
      };
    });

  return {
    totalDiterima,
    totalDisetor,
    totalKewajibanBelumKembali,
    totalHakBelumKembali,
    rows,
  };
}
