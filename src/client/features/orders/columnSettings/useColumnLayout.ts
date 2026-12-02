import { createPersistentStore, type StoreUpdate } from '@client/lib/persistentStore';
import {
  isDefaultLayout,
  parseStoredLayout,
  serializeLayout,
  type ColumnLayout,
} from './columnLayout';

export const COLUMN_LAYOUT_STORAGE_KEY = 'enterprise-data-explorer:orders:columns';

export type LayoutUpdate = StoreUpdate<ColumnLayout>;

/** The saved column layout. The default layout is not stored, so later default changes reach the user. */
export const useColumnLayout = createPersistentStore<ColumnLayout>({
  key: COLUMN_LAYOUT_STORAGE_KEY,
  parse: parseStoredLayout,
  serialize: (layout) => (isDefaultLayout(layout) ? null : serializeLayout(layout)),
});
