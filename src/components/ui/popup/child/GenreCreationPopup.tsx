"use client";

import { Input } from "@behindthemusictree/ui";
import { useState } from "react";
import { toast } from "sonner";
import { BasePopup, BasePopupProps } from "@behindthemusictree/grow-ui/popup";
import { CriteriaMinimum, useCancelGenreCreation, useCreateGenre } from "@behindthemusictree/grow-core/genre-tree";
import { ClientError } from "@behindthemusictree/grow-core/transport";
import { BANNER_HEIGHT } from "@lib/constants/layout";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

type GenreCreationPopupProps = Omit<BasePopupProps, "title" | "children" | "icon" | "isDismissable" | "onClose"> & {
  onClose: () => void;
  parent: CriteriaMinimum;
};

// Owns its mutations: showPopup stores a frozen element, so formErrors passed as props would never update.
export default function GenreCreationPopup({ onClose, parent, ...rest }: GenreCreationPopupProps) {
  const [name, setName] = useState("");
  const create = useCreateGenre("reference", getGrowBackendBaseUrl);
  const cancel = useCancelGenreCreation("reference", getGrowBackendBaseUrl);
  const created = create.data;

  const submit = () => {
    if (create.isPending) return;
    create.mutate({ name, parent: parent.uuid });
  };

  const cancelCreation = () => {
    if (!created || cancel.isPending) return;
    cancel.mutate(
      { itemId: created.itemId },
      {
        onSuccess: () => {
          onClose();
          toast.success(`Creation of "${created.name}" cancelled`);
        },
      },
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submit();
  };

  // Distinct keys: the confirmation must not reuse the Save button, or a second Enter would cancel the creation.
  if (created) {
    return (
      <BasePopup
        key="created"
        {...rest}
        onClose={onClose}
        title="Genre saved"
        topOffset={BANNER_HEIGHT}
        isDismissable={!cancel.isPending}
        showOkButton
        showCancelButton={!cancel.isPending}
        okButtonText="Cancel creation"
        cancelButtonText="Close"
        okButtonPending={cancel.isPending}
        onOk={cancelCreation}
        onCancel={onClose}
        children={
          <div className="space-y-4">
            <p className="text-body">
              &quot;{created.name}&quot; will appear under {parent.name} after the next graph import.
            </p>
            {cancel.error && (
              <p role="alert" className="text-red-500">
                {(cancel.error instanceof ClientError && cancel.error.detail) || cancel.error.message}
              </p>
            )}
          </div>
        }
      />
    );
  }

  return (
    <BasePopup
      key="form"
      {...rest}
      onClose={onClose}
      title="Create Genre"
      topOffset={BANNER_HEIGHT}
      isDismissable={!create.isPending}
      showOkButton
      showCancelButton={!create.isPending}
      okButtonText="Save"
      cancelButtonText="Cancel"
      okButtonPending={create.isPending}
      onOk={submit}
      onCancel={onClose}
      children={
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-4">
              <label className="block text-body font-medium text-gray-700 mb-1">Parent</label>
              <Input type="text" name="parent" value={parent.name} disabled />
            </div>
            <div className="space-y-4">
              <label className="block text-body font-medium text-gray-700 mb-1">Name</label>
              <Input type="text" name="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
          </div>
          {create.formErrors.length > 0 && (
            <div className="flex justify-end gap-3">
              {create.formErrors.map((error, index) => (
                <p key={index} className="text-red-500">
                  {error.message}
                </p>
              ))}
            </div>
          )}
        </form>
      }
    />
  );
}
