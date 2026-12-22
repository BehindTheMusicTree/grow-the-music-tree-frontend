"use client";

import { Input } from "@behindthemusictree/ui";
import { useId } from "react";
import { z } from "zod";
import { useFetchWrapper, useQueryWithParse } from "@behindthemusictree/grow-core/transport";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

const AttachableSchema = z.array(
  z
    .object({ id: z.string().min(1), name: z.string().min(1), startYear: z.number().int().nullable(), endYear: z.number().int().nullable() })
    .strict(),
);

const period = ({ startYear, endYear }: { startYear: number | null; endYear: number | null }) =>
  startYear === null && endYear === null ? "" : ` (${startYear ?? ""}–${endYear ?? ""})`;

type Props = {
  label: string;
  value: string;
  onChange: (entityId: string) => void;
};

/**
 * Picks the place a tradition is attached to: any region of the latest map, of any period, including those that have
 * no genre yet. The id stays editable, since a Glottocode names an entity the map does not list.
 */
export default function EntityPicker({ label, value, onChange }: Props) {
  const id = useId();
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const { data } = useQueryWithParse({
    queryKey: ["regionMap", "attachable"],
    queryFn: () => fetch("regions/map/attachable/", true, false, {}),
    schema: AttachableSchema,
    context: "EntityPicker",
  });
  const current = data?.find((target) => target.id === value);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-body font-medium text-gray-700">
        {label}
      </label>
      <Input
        id={id}
        list={`${id}-targets`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={`${id}-targets`}>
        {data?.map((target) => (
          <option key={target.id} value={target.id}>
            {target.name}
            {period(target)}
          </option>
        ))}
      </datalist>
      {current && <p className="text-caption text-gray-500">{current.name}</p>}
    </div>
  );
}
