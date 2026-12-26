// SIMULATED provisioner: nothing is started and the host never resolves (.invalid, RFC 2606).
// A real backend replaces this file and keeps the same shape: both methods are synchronous,
// throw on failure, and teardown must be safe to call more than once.
export function createProvisioner() {
  return {
    provision(lease) {
      const host = `${lease.id.toLowerCase().replaceAll('_', '-')}.compute.invalid`;
      return {
        simulated: true,
        ssh_command: `ssh renter@${host}`,
        note: 'Simulated lease: no machine was started and this host does not exist.',
      };
    },
    teardown() {
      return { simulated: true };
    },
  };
}
