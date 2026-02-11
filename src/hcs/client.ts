// HCS client — Phase 2 stub
// Will integrate with @hashgraph/sdk for local Hedera node

export async function submitToHCS(
  _topicId: string,
  _message: string,
): Promise<{ sequenceNumber: number }> {
  throw new Error('HCS integration not yet implemented (Phase 2)');
}

export async function queryHCS(
  _topicId: string,
): Promise<Array<{ sequenceNumber: number; message: string; timestamp: string }>> {
  throw new Error('HCS integration not yet implemented (Phase 2)');
}
