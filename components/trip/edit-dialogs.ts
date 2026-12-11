import { createLazyDialog } from "@/components/ui/lazy-loader";

const closeByOpenChange = (props: { onOpenChange: (open: boolean) => void }) => props.onOpenChange(false);

export const ItemFormDialog = createLazyDialog(() => import("@/components/trip/item-form-dialog").then((m) => m.ItemFormDialog), closeByOpenChange);
export const TransportFormDialog = createLazyDialog(() => import("@/components/trip/transport-form-dialog").then((m) => m.TransportFormDialog), closeByOpenChange);
export const AccommodationFormDialog = createLazyDialog(() => import("@/components/trip/accommodation-form-dialog").then((m) => m.AccommodationFormDialog), closeByOpenChange);

export const EDIT_DIALOGS = [ItemFormDialog, TransportFormDialog, AccommodationFormDialog];
