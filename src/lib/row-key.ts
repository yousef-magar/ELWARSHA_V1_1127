let n = 0;
/** React key for a new form row. Not crypto.randomUUID: browsers remove it on http:// addresses, which is how phones open the app. */
export const rowKey = () => `new-${++n}`;
