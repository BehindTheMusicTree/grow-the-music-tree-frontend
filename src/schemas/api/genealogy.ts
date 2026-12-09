import { zV1GenealogyRetrieveResponse } from "@behindthemusictree/grow-api";
import type { z } from "zod";

/** The link kinds the chart knows how to draw. The API's `kind` is open: any other value is not drawn. */
export const TRADITION_LINK_KINDS = ["lineage", "association"] as const;

export const GenealogySchema = zV1GenealogyRetrieveResponse;

export type Genealogy = z.output<typeof GenealogySchema>;
export type GenealogyColumn = Genealogy["columns"][number];
export type GenealogyLane = GenealogyColumn["lanes"][number];
export type GenealogyRegion = Genealogy["regions"][number];
export type GenealogyBand = Genealogy["bands"][number];
export type GenealogyTradition = Genealogy["traditions"][number];
export type GenealogyTraditionLink = Genealogy["traditionLinks"][number];
