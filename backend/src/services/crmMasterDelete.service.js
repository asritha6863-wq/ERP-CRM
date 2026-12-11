import prisma from '../utils/prisma.js';

/**
 * Deleting CRM masters (lead source, lead status, stage, lost reason, customer category, area, location, channel).
 * An entry can be deleted only when nothing uses it; otherwise the user is told to set it inactive.
 * Some masters are linked by id (lead.sourceId), others by name (lead.area, lead.location, lead.marketingChannel).
 */
const ci = (name) => ({ equals: name, mode: 'insensitive' });
const MASTERS = {
  'lead-sources':        { model: 'leadSource',       uses: (r) => [['lead', { sourceId: r.id }]] },
  'lead-statuses':       { model: 'leadStatus',       uses: (r) => [['lead', { statusId: r.id }]] },
  'pipeline-stages':     { model: 'pipelineStage',    uses: (r) => [['lead', { stageId: r.id }], ['deal', { stageId: r.id }]] },
  'lost-reasons':        { model: 'lostReason',       uses: (r) => [['deal', { lostReasonId: r.id }]] },
  'customer-categories': { model: 'customerCategory', uses: (r) => [['customer', { categoryId: r.id }]] },
  areas:                 { model: 'area',             uses: (r) => [['lead', { area: ci(r.name) }], ['customer', { area: ci(r.name) }]] },
  locations:             { model: 'location',         uses: (r) => [['lead', { location: ci(r.name) }], ['area', { locations: { contains: r.name, mode: 'insensitive' } }]] },
  channels:              { model: 'channel',          uses: (r) => [['lead', { marketingChannel: ci(r.name) }]] },
  'contact-types':       { model: 'contactType',      uses: (r) => [['contact', { typeId: r.id }]] },
};
const NOUN = { lead: 'lead', deal: 'deal', customer: 'customer', area: 'area', contact: 'contact' };
export const isCrmMaster = (entity) => !!MASTERS[entity];

export async function deleteCrmMaster(entity, id) {
  const cfg = MASTERS[entity];
  const row = await prisma[cfg.model].findUnique({ where: { id } });
  if (!row) throw { statusCode: 404, message: 'Not found' };
  const counts = await Promise.all(cfg.uses(row).map(async ([model, where]) => [model, await prisma[model].count({ where })]));
  const used = counts.filter(([, n]) => n > 0);
  if (used.length) {
    const list = used.map(([m, n]) => `${n} ${NOUN[m]}${n === 1 ? '' : 's'}`).join(' and ');
    throw { statusCode: 409, message: `"${row.name}" is used by ${list}, so it cannot be deleted. Set it inactive instead.` };
  }
  await prisma[cfg.model].delete({ where: { id } });
  return { deleted: true };
}
