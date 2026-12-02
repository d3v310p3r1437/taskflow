// UI building blocks — safe to import from Server Components
export { PageHeader } from "./PageHeader";
export type { Breadcrumb } from "./PageHeader";

export { DataTable, DataCardField } from "./DataTable";
export type { ColumnDef } from "./DataTable";

export { EmptyState } from "./EmptyState";
export { Pager } from "./Pager";
export { ConfirmDialog } from "./ConfirmDialog";
export { ModalFrame } from "./ModalFrame";
export { PageSkeleton, Skeleton } from "./LoadingSkeleton";
export { StatusScreen } from "./StatusScreen";
export { StatusBadge } from "./StatusBadge";
export type { StatusVariant } from "./StatusBadge";

export { UserAvatar } from "./UserAvatar";
export type { UserAvatarSize } from "./UserAvatar";

export { UnitCombobox } from "./UnitCombobox";
export type { UnitOption } from "./UnitCombobox";

// Form primitives (custom wrappers only — import react-hook-form directly in forms)
export { FormField, FieldShell, FormError, FormLabel, inputClass } from "./form/FormField";
export { FormActions } from "./form/FormActions";
export { LocationCombobox } from "./LocationCombobox";
export { MapLocationPicker } from "./MapLocationPicker";
export type { MapLocationPickerProps } from "./MapLocationPicker";
export { FileAttachment } from "./FileAttachment";
export { RichTextEditor } from "./RichTextEditor";
export { RichTextContent } from "./RichTextContent";
export { DailyBriefingModal } from "./DailyBriefingModal";
