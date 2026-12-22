import "@tanstack/react-query";

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: {
      errorDisplay?: "inline";
    };
    mutationMeta: {
      blocking?: boolean;
      pendingLabel?: (variables: unknown) => string;
      errorDisplay?: "inline";
    };
  }
}
