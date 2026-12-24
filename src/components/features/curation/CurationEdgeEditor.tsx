"use client";

import { Select, Textarea } from "@behindthemusictree/ui";
import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { BasePopup } from "@behindthemusictree/grow-ui/popup";
import { useFetchWrapper, useValidatedMutation } from "@behindthemusictree/grow-core/transport";
import { zGenreEdgeActionEnum, zRelationEnum } from "@behindthemusictree/grow-api";
import GenrePicker from "@components/features/curation/GenrePicker";
import { BANNER_HEIGHT } from "@lib/constants/layout";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import {
  CurationEdgeSchema,
  EDGE_ACTIONS,
  EDGE_RELATIONS,
  EDGE_TARGET_TITLES,
  ITEM_ID_PATTERN,
  type CurationEdge,
  type EdgeAction,
  type EdgeRelation,
} from "@schemas/api/curation";

type Props = {
  /** Absent when adding an edge. */
  edge?: CurationEdge;
  /** The genre a new edge is added for. */
  itemId?: string;
  labels: Record<string, string>;
  onClose: () => void;
};

const FIELD_TITLES: Record<string, string> = {
  relation: "Relation",
  item_id: "Genre",
  action: "Action",
  reason: "Raison",
};

const EdgeInputSchema = z.object({
  relation: zRelationEnum,
  item_id: z.string().min(1, "Choisir un genre"),
  target_item_id: z.string().regex(ITEM_ID_PATTERN, "Choisir un genre"),
  action: zGenreEdgeActionEnum,
  reason: z.string(),
});

type EdgeInput = z.infer<typeof EdgeInputSchema>;

/** Server error keys come back camelCased (`targetItemId`); form errors are keyed like the body. */
const errorField = (field: string) =>
  field.replace(/^edge\./, "").replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

export default function CurationEdgeEditor({ edge, itemId, labels, onClose }: Props) {
  const id = useId();
  const router = useRouter();
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  // Editing is disabled for the edges whose relation or action this build does not know.
  const [input, setInput] = useState<EdgeInput>(() =>
    edge
      ? {
          relation: edge.row.relation as EdgeRelation,
          item_id: edge.row.item_id,
          target_item_id: edge.row.target_item_id,
          action: edge.row.action as EdgeAction,
          reason: edge.row.reason,
        }
      : { relation: "classification", item_id: itemId ?? "", target_item_id: "", action: "assert", reason: "" },
  );
  const inputSchema = useMemo(() => z.object({ edge: EdgeInputSchema }), []);
  const { mutate, formErrors, isPending } = useValidatedMutation({
    inputSchema,
    outputSchema: CurationEdgeSchema,
    meta: { blocking: false },
    mutationFn: ({ edge: data }) => {
      const { item_id, ...patch } = data;
      return fetch(edge ? `curation/edges/${edge.uuid}/` : "curation/edges/", true, {
        method: edge ? "PATCH" : "POST",
        body: JSON.stringify(edge ? patch : { item_id, ...patch }),
      });
    },
    onSuccess: () => {
      router.refresh();
      onClose();
    },
  });

  const submit = () => {
    if (isPending) return;
    mutate({ edge: input });
  };
  const set = <K extends keyof EdgeInput>(field: K, value: EdgeInput[K]) =>
    setInput((current) => ({ ...current, [field]: value }));
  const titles: Record<string, string> = { ...FIELD_TITLES, target_item_id: EDGE_TARGET_TITLES[input.relation] };

  return (
    <BasePopup
      title={edge ? "Modifier l'arête" : "Ajouter une arête"}
      topOffset={BANNER_HEIGHT}
      isDismissable
      showOkButton
      showCancelButton
      okButtonText="Enregistrer"
      cancelButtonText="Annuler"
      okButtonPending={isPending}
      onOk={submit}
      onCancel={onClose}
      onClose={onClose}
      className="w-full h-full overflow-y-auto max-md:rounded-none md:w-[40rem] md:h-auto md:max-h-[85vh]"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-relation`} className="text-body font-medium text-gray-700">
            {FIELD_TITLES.relation}
          </label>
          <Select
            id={`${id}-relation`}
            value={input.relation}
            onChange={(event) => set("relation", event.target.value as EdgeRelation)}
          >
            {Object.entries(EDGE_RELATIONS).map(([relation, title]) => (
              <option key={relation} value={relation}>
                {title}
              </option>
            ))}
          </Select>
        </div>
        {edge ? (
          <p className="text-body">
            <span className="font-medium text-gray-700">{FIELD_TITLES.item_id} : </span>
            {labels[input.item_id] || input.item_id}
          </p>
        ) : (
          <GenrePicker
            label={FIELD_TITLES.item_id}
            value={input.item_id}
            defaultText={labels[input.item_id] || input.item_id}
            onChange={(value) => set("item_id", value)}
            source="catalog"
          />
        )}
        <GenrePicker
          label={titles.target_item_id}
          value={input.target_item_id}
          defaultText={labels[input.target_item_id] || input.target_item_id}
          onChange={(value) => set("target_item_id", value)}
          source="catalog"
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-action`} className="text-body font-medium text-gray-700">
            {FIELD_TITLES.action}
          </label>
          <Select
            id={`${id}-action`}
            value={input.action}
            onChange={(event) => set("action", event.target.value as EdgeAction)}
          >
            {Object.entries(EDGE_ACTIONS).map(([action, title]) => (
              <option key={action} value={action}>
                {title}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-reason`} className="text-body font-medium text-gray-700">
            {FIELD_TITLES.reason}
          </label>
          <Textarea id={`${id}-reason`} value={input.reason} onChange={(event) => set("reason", event.target.value)} />
        </div>
        {formErrors.length > 0 && (
          <div role="alert" className="flex flex-col gap-1 text-red-500">
            {formErrors.map((error, index) => {
              const field = errorField(error.field);
              return (
                <p key={index}>
                  {titles[field] ? `${titles[field]} : ` : ""}
                  {error.message}
                </p>
              );
            })}
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </BasePopup>
  );
}
