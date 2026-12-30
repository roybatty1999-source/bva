import { supabase } from '../supabaseClient';

const DIMENSIONE_PAGINA_ASSOCIAZIONI = 1000;

export async function caricaAssociazioniAllenamentiDaDb(): Promise<
  Record<string, unknown>[]
> {
  const associazioni: Record<string, unknown>[] = [];
  let offset = 0;
  let totale: number | null = null;

  while (totale === null || offset < totale) {
    const { data, count, error } = await supabase
      .from('allenamenti_teams')
      .select('*', { count: 'exact' })
      .order('id', { ascending: true })
      .range(offset, offset + DIMENSIONE_PAGINA_ASSOCIAZIONI - 1);

    if (error) {
      throw new Error(
        `Errore caricamento associazioni allenamenti: ${error.message}`
      );
    }

    const pagina = (data ?? []) as Record<string, unknown>[];
    associazioni.push(...pagina);
    if (count !== null) totale = count;
    offset += pagina.length;

    if (pagina.length === 0) break;
  }

  return associazioni;
}
