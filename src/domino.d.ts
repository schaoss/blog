// The upstream declaration uses the unscoped package name.
declare module '@mixmark-io/domino' {
  const domino: { createDocument(html: string): Document }
  export default domino
}
