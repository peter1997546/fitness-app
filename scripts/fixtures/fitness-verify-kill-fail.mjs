const original = process.kill.bind(process);
process.kill = (pid, signal) => {
  if (signal === 0 || signal === "0" || signal === undefined) {
    return original(pid, signal);
  }
  const error = new Error("kill blocked");
  /** @type {NodeJS.ErrnoException} */ (error).code = "EPERM";
  throw error;
};
