interface RequestState {
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  data?: { requirements: readonly { status: string }[] };
}

export function submissionStatus(requests: RequestState, design?: "pending" | "changed") {
  const retry = requests.isError || (!requests.isFetching && !requests.isPending && !requests.data);
  const checking = requests.isFetching || requests.isPending;
  const count = checking || retry ? 0 : requests.data?.requirements.filter(r => r.status === "open").length ?? 0;
  const messages: string[] = [];
  if (retry) messages.push("Unable to verify client requests.");
  else if (checking) messages.push("Checking client requests before submitting…");
  else if (count) messages.push("Resolve " + count + " open client request" + (count === 1 ? "" : "s") + " before submitting.");
  if (design === "changed") messages.push("Scope changed. Revised design approval is required.");
  if (design === "pending") messages.push("Awaiting design approval.");
  return { message: messages.join(" "), retry, count };
}
