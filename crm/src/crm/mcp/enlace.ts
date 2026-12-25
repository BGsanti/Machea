/** Abre en Claude la ventana «Agregar conector» ya llena (claude.com/docs/connectors/building/directory-vs-custom). */
export const enlaceClaude = (url: string) => `https://claude.ai/customize/connectors?${new URLSearchParams({ modal: "add-custom-connector", connectorName: "Machea", connectorUrl: url })}`;
