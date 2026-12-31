// Git records are NUL-delimited. Decoding incrementally also handles a UTF-8
// character split across two pipe reads.
export async function readRecords(source, visit) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  for await (const chunk of source) {
    const parts = decoder.decode(chunk, { stream: true }).split('\0');
    parts[0] = pending + parts[0];
    pending = parts.pop();
    for (const record of parts) visit(record);
  }
  pending += decoder.decode();
  if (pending) throw new Error('Incomplete Git tree record');
}
