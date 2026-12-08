// Configuration objects that drive MasterCrudScreen for each master entity

export const BRANCHES_CONFIG = {
  entity: 'branches',
  title: 'Branches',
  singular: 'Branch',
  hasIsActive: false,
  columns: [
    { key: 'name',    header: 'Name',    sortable: true },
    { key: 'address', header: 'Address', render: (v) => v || '—' },
    { key: 'phone',   header: 'Phone',   render: (v) => v || '—' },
  ],
  fields: [
    { key: 'name',    label: 'Branch Name', required: true },
    { key: 'address', label: 'Address' },
    { key: 'phone',   label: 'Phone' },
  ],
};

export const LEAD_STATUSES_CONFIG = {
  entity: 'lead-statuses',
  title: 'Lead Statuses',
  singular: 'Lead Status',
  hasIsActive: true,
  columns: [
    { key: 'name',  header: 'Name',  sortable: true },
    {
      key: 'color',
      header: 'Color',
      render: (val) => (
        <div className="flex items-center gap-2">
          <span style={{ background: val }} className="w-4 h-4 rounded-full inline-block border border-gray-200" />
          <span className="text-gray-500 text-xs">{val}</span>
        </div>
      ),
    },
  ],
  fields: [
    { key: 'name',  label: 'Status Name', required: true },
    { key: 'color', label: 'Colour',       type: 'color', defaultValue: '#6b7280' },
  ],
};

export const PIPELINE_STAGES_CONFIG = {
  entity: 'pipeline-stages',
  title: 'Pipeline Stages',
  singular: 'Pipeline Stage',
  hasIsActive: true,
  columns: [
    { key: 'name',  header: 'Stage Name', sortable: true },
    { key: 'order', header: 'Order',      sortable: true },
  ],
  fields: [
    { key: 'name',  label: 'Stage Name', required: true },
    { key: 'order', label: 'Order',       type: 'number', defaultValue: 0 },
  ],
};

export const LOST_REASONS_CONFIG = {
  entity: 'lost-reasons',
  title: 'Lost Reasons',
  singular: 'Lost Reason',
  hasIsActive: true,
  columns: [
    { key: 'name', header: 'Reason', sortable: true },
  ],
  fields: [
    { key: 'name', label: 'Reason', required: true },
  ],
};

export const CUSTOMER_CATEGORIES_CONFIG = {
  entity: 'customer-categories',
  title: 'Customer Categories',
  singular: 'Customer Category',
  hasIsActive: true,
  columns: [
    { key: 'name', header: 'Category Name', sortable: true },
  ],
  fields: [
    { key: 'name', label: 'Category Name', required: true },
  ],
};

export const CONTACT_TYPES_CONFIG = {
  entity: 'contact-types',
  title: 'Contact Types',
  singular: 'Contact Type',
  hasIsActive: true,
  columns: [
    { key: 'name', header: 'Type Name', sortable: true },
  ],
  fields: [
    { key: 'name', label: 'Type Name', required: true },
  ],
};

export const COMPANIES_CONFIG = {
  entity: 'companies',
  title: 'Companies',
  singular: 'Company',
  hasIsActive: true,
  columns: [
    { key: 'name', header: 'Company Name', sortable: true },
  ],
  fields: [
    { key: 'name', label: 'Company Name', required: true },
  ],
};

export const STAGE_MASTER_CONFIG = {
  entity: 'pipeline-stages',
  title: 'CRM Stage Master',
  badge: 'PIPELINE CONFIGURATION',
  subtitle: 'Configure pipeline stages, stage ordering and visual identifiers',
  addLabel: '+ Add Stage',
  totalLabel: 'TOTAL STAGES',
  singular: 'Stage',
  hasIsActive: true,
  hasCode: true,
  hasOrder: false,
  icon: null, // set in route
  columns: [
    { key: 'name',  header: 'Stage Name', bold: true },
    { key: 'color', header: 'Color Identifier' },
  ],
  fields: [
    { key: 'name',  label: 'Stage Name', required: true },
    { key: 'order', label: 'Order', type: 'number', defaultValue: 0 },
    { key: 'color', label: 'Color Identifier', type: 'color', defaultValue: '#ec4899', placeholder: 'e.g. PINK-500' },
  ],
};

export const AREA_MASTER_CONFIG = {
  entity: 'areas',
  title: 'CRM Area Master',
  badge: 'TERRITORY MANAGEMENT',
  subtitle: 'Configure customer areas, postal codes, and branch associations',
  addLabel: '+ Add Area',
  totalLabel: 'TOTAL AREAS',
  singular: 'Area',
  hasIsActive: true,
  hasCode: true,
  searchPlaceholder: 'Search areas, pincode, locations…',
  columns: [
    { key: 'name',      header: 'Area Name',  bold: true },
    {
      key: 'branch',
      header: 'Branch',
      render: (_, row) => row.branch
        ? <span className="text-sm text-gray-700">{row.branch.name}</span>
        : <span className="text-gray-300 text-sm">—</span>,
    },
    { key: 'pincode',   header: 'Pincode',    render: (v) => v || <span className="text-gray-300">—</span> },
    {
      key: 'locations',
      header: 'Locations',
      render: (v) => v
        ? <span className="flex flex-wrap gap-1">{String(v).split(",").map((l) => l.trim()).filter(Boolean).map((l) => <span key={l} className="inline-flex items-center px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-700 text-[11px] font-medium uppercase">{l}</span>)}</span>
        : <span className="text-gray-400 text-xs italic">No locations</span>,
    },
  ],
  fields: [
    { key: 'name',      label: 'Area Name',   required: true },
    { key: 'branchId',  label: 'Branch',      type: 'branch' },
    { key: 'pincode',   label: 'Pincode',     placeholder: 'e.g. 673027' },
    { key: 'locations', label: 'Locations',   placeholder: 'e.g. KONDOTTY' },
  ],
};

export const LOCATION_MASTER_CONFIG = {
  entity: 'locations',
  title: 'CRM Location Master',
  badge: 'REGIONAL HUBS',
  subtitle: 'Configure customer locations and geographical groupings',
  addLabel: '+ Add Location',
  totalLabel: 'TOTAL LOCATIONS',
  singular: 'Location',
  hasIsActive: true,
  hasCode: true,
  searchPlaceholder: 'Search locations…',
  columns: [
    { key: 'name', header: 'Location Name', bold: true },
  ],
  fields: [
    { key: 'name', label: 'Location Name', required: true },
  ],
};

export const LEAD_SOURCE_MASTER_CONFIG = {
  entity: 'lead-sources',
  title: 'Lead Source Master',
  badge: 'LEAD ORIGINS',
  subtitle: 'Configure customer acquisition lead sources (Walk-in, Website, Instagram, Facebook, etc.)',
  addLabel: '+ Add Source',
  totalLabel: 'TOTAL SOURCES',
  singular: 'Lead Source',
  hasIsActive: true,
  hasCode: true,
  columns: [
    { key: 'name', header: 'Source Description', bold: true },
  ],
  fields: [
    { key: 'name', label: 'Source Name', required: true },
    {
      key: 'defaultChannel',
      label: 'Default Channel',
      type: 'select',
      options: [
        { value: 'OUTDOOR', label: 'Outdoor' },
        { value: 'INSTORE', label: 'Instore' },
      ],
      defaultValue: 'OUTDOOR',
    },
  ],
};

export const CHANNEL_MASTER_CONFIG = {
  entity: 'channels',
  title: 'CRM Channel Master',
  badge: 'ATTRIBUTION',
  subtitle: 'Configure attribution channels for leads and marketing segmentation',
  addLabel: '+ Add Channel',
  totalLabel: 'TOTAL CHANNELS',
  singular: 'Channel',
  hasIsActive: true,
  hasCode: true,
  columns: [
    { key: 'name', header: 'Channel Name', bold: true },
  ],
  fields: [
    { key: 'name', label: 'Channel Name', required: true },
  ],
};

export const LEAD_STATUS_MASTER_CONFIG = {
  entity: 'lead-statuses',
  title: 'CRM Status Master',
  badge: 'PIPELINE STATUSES',
  subtitle: 'Configure lead pipeline statuses and color indicators',
  addLabel: '+ Add Status',
  totalLabel: 'TOTAL STATUSES',
  singular: 'Status',
  hasIsActive: true,
  hasCode: true,
  columns: [
    { key: 'name',  header: 'Status Name', bold: true },
    { key: 'color', header: 'Color' },
  ],
  fields: [
    { key: 'name',  label: 'Status Name', required: true },
    { key: 'color', label: 'Color', type: 'color', defaultValue: '#6b7280', placeholder: 'e.g. EMERALD-500' },
  ],
};


// ── Products & Items masters ──────────────────────────────
// All share one screen layout: Name, Code, Description (+ a parent for Sub-Category / Sub Collection).
const PRODUCT_MASTER_LIST = [
  { kind: 'products',           title: 'Product Master',          singular: 'Product' },
  { kind: 'models',             title: 'Model Master',            singular: 'Model' },
  { kind: 'design-names',       title: 'Design Name Master',      singular: 'Design Name' },
  { kind: 'forms',              title: 'Form Master',             singular: 'Form' },
  { kind: 'sub-collections',    title: 'Sub Collection Master',   singular: 'Sub Collection', parent: { entity: 'collections', label: 'Collection' } },
  { kind: 'categories',         title: 'Category Master',         singular: 'Category' },
  { kind: 'product-categories', title: 'Product Category Master', singular: 'Product Category' },
  { kind: 'sub-categories',     title: 'Sub-Category Master',     singular: 'Sub-Category', parent: { entity: 'categories', label: 'Category' } },
  { kind: 'brands',             title: 'Brand Master',            singular: 'Brand' },
  { kind: 'labs',               title: 'Lab Master',              singular: 'Lab', hint: 'Certification labs, e.g. IGI, GIA' },
  { kind: 'sizes',              title: 'Sizes Master',            singular: 'Size' },
  { kind: 'genders',            title: 'Gender Master',           singular: 'Gender' },
  { kind: 'metal-colors',       title: 'Metal Color Master',      singular: 'Metal Color', hint: 'e.g. Yellow, Rose, White' },
  { kind: 'collections',        title: 'Collection Master',       singular: 'Collection' },
  { kind: 'workstyles',         title: 'Workstyle Master',        singular: 'Workstyle' },
  { kind: 'articles',           title: 'Article Master',          singular: 'Article' },
  { kind: 'purities',           title: 'Purity Master',           singular: 'Purity', badge: 'STONES & MATERIALS', hint: 'Metal purities used on products, e.g. 22K, 18K, 925' },
  { kind: 'suppliers',          title: 'Supplier Master',         singular: 'Supplier', badge: 'ORGANIZATION', hint: 'Vendors and manufacturers who supply your designs' },
];

export const PRODUCT_MASTER_CONFIGS = Object.fromEntries(PRODUCT_MASTER_LIST.map((m) => [m.kind, {
  entity: m.kind,
  title: m.title,
  badge: m.badge || 'PRODUCTS & ITEMS',
  subtitle: m.hint || `Configure ${m.singular.toLowerCase()} values used for jewellery items`,
  addLabel: `+ Add ${m.singular}`,
  totalLabel: 'TOTAL',
  singular: m.singular,
  hasIsActive: true,
  hasCode: false,
  noImport: true,
  searchPlaceholder: 'Search name or code…',
  columns: [
    { key: 'name', header: `${m.singular} Name`, bold: true },
    { key: 'code', header: 'Code', render: (v) => (v ? <span className="font-mono text-xs text-gray-600">{v}</span> : <span className="text-gray-300">—</span>) },
    ...(m.parent ? [{ key: 'parent', header: m.parent.label, render: (v) => v?.name || <span className="text-gray-300">—</span> }] : []),
    { key: 'description', header: 'Description', render: (v) => v || <span className="text-gray-300">—</span> },
  ],
  fields: [
    { key: 'name', label: `${m.singular} Name`, required: true },
    { key: 'code', label: 'Code', placeholder: 'Optional short code' },
    ...(m.parent ? [{ key: 'parentId', label: m.parent.label, type: 'lookup', entity: m.parent.entity, emptyLabel: `No ${m.parent.label.toLowerCase()}` }] : []),
    { key: 'description', label: 'Description', placeholder: 'Optional' },
  ],
}]));

// ── Products & Items master screens (CatalogMasterScreen) ──
// count: which usage number the list shows ('models' | 'products' | 'barcodes')
const s = (singular, title, badge, subtitle, extra = {}) => ({ singular, title, badge, subtitle, ...extra });
const CATALOG_SCREEN_LIST = {
  'categories':         s('Category', 'Category Master', 'Taxonomy', 'Top-level taxonomy, unit of measurement types, and barcode label assignments', { placeholder: 'e.g. Gold, Diamond, Platinum, Silver', count: 'products', plural: 'categories', searchHint: 'Search categories by name…', unitType: true, labelDesign: true, branches: true, view: true, exportImport: true }),
  'label-designs':      s('Label Design', 'Label Design Master', 'System Configuration', 'Barcode label designs that categories can use by default (e.g. Gold SKU, Diamond Temp, Uncut)', { placeholder: 'e.g. Gold SKU', count: 'categories' }),
  'product-categories': s('Product Category', 'Product Category Master', 'Classification', 'Sub-genre classifications (e.g. Bridal Wear, Antique, Temple Jewellery)', { placeholder: 'e.g. Bridal Wear, Antique, Casual', count: 'models', plural: 'product categories' }),
  'sub-categories':     s('Sub-Category', 'Sub-Category Master', 'Taxonomy', 'Hierarchical category division and item sub-type mappings', { parent: { entity: 'categories', label: 'Category' }, plural: 'sub-categories' }),
  'brands':             s('Brand', 'Brand Master', 'Branding', 'Manufacturer, luxury brand trademarks, and OEM vendor associations', { placeholder: 'e.g. Swatch, Rolex, Cartier', count: 'products' }),
  'labs':               s('Lab', 'Lab Master', 'Certification', 'Certification laboratories (e.g. GIA, IGI, SGL, HRD) and hallmarking entities', { placeholder: 'e.g. GIA, IGI, SGL', count: 'barcodes', showStatus: true }),
  'models':             s('Model', 'Model Names', 'Design Catalog', 'Simple list of model names', { placeholder: 'e.g. Generic' }),
  'design-names':       s('Design Name', 'Design Name Master', 'Design Catalog', 'Named designs used on models (e.g. Floral Halo, Peacock)', { placeholder: 'e.g. Floral Halo', count: 'models' }),
  'forms':              s('Form', 'Form Master', 'Construction', 'How a piece is made (e.g. Solid, Hollow, Casting)', { placeholder: 'e.g. Solid, Hollow', count: 'models' }),
  'collections':        s('Collection', 'Collection Master', 'Merchandising', 'Marketing collections that group designs (e.g. Heritage, Bridal 2026)', { placeholder: 'e.g. Heritage', count: 'models' }),
  'sub-collections':    s('Sub Collection', 'Sub Collection Master', 'Merchandising', 'Smaller groups inside a collection', { parent: { entity: 'collections', label: 'Collection' } }),
  'sizes':              s('Size', 'Sizes Master', 'Dimensions', 'Ring, bangle and chain sizes (e.g. 12, 2.4, Free Size)', { placeholder: 'e.g. 12, 2.4, Free Size', count: 'models' }),
  'genders':            s('Gender', 'Gender Master', 'Audience', 'Who a design is made for (e.g. Women, Men, Kids, Unisex)', { placeholder: 'e.g. Women, Men, Kids', count: 'models' }),
  'metal-colors':       s('Metal Color', 'Metal Color Master', 'Finish', 'Metal colour finishes (e.g. Yellow, Rose, White)', { placeholder: 'e.g. Yellow, Rose, White', count: 'models' }),
  'workstyles':         s('Workstyle', 'Workstyle Master', 'Craft', 'Craft techniques (e.g. Handmade, Machine, Filigree)', { placeholder: 'e.g. Handmade, Filigree', count: 'models' }),
  'articles':           s('Article', 'Article Master', 'Item Type', 'Item types (e.g. Ring, Necklace, Bangle, Earring)', { placeholder: 'e.g. Ring, Necklace', count: 'models' }),
  'purities':           s('Purity', 'Purity Master', 'Stones & Materials', 'Metal purities used on products (e.g. 22K, 18K, 925)', { placeholder: 'e.g. 22K, 18K, 925', count: 'products', plural: 'purities' }),
  'suppliers':          s('Supplier', 'Supplier Master', 'Organization', 'Vendors and manufacturers who supply your designs; the code shows as Vendor Code', { placeholder: 'e.g. Ariha Diamond Jewellery Pvt Ltd', count: 'models', withCode: true }),
};
export const CATALOG_MASTER_SCREENS = Object.fromEntries(
  Object.entries(CATALOG_SCREEN_LIST).map(([entity, c]) => [entity, { entity, ...c }]),
);
