let maskSession = null;

function activeMask() {
  return maskSession?.drafts.get(maskSession.index);
}
function setMaskSession(next) {
  maskSession = next;
}
function isMaskOpen() {
  return Boolean(maskSession);
}
export { maskSession, activeMask, setMaskSession, isMaskOpen };
