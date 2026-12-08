async function caricaAssociazioniAllenamentiDb() {
    const { data, error } = await supabase.from('allenamenti_teams').select('*');
    if (error) {
      setErroreMessaggio(`Errore caricamento associazioni allenamenti: ${error.message}`);
      return;
    }
    const righe = (data ?? []) as Record<string, unknown>[];
    const mappate: AssociazioneAllenamentoTeam[] = righe
      .map((riga, idx) => {
        const campoVal = Number(riga.campo ?? 1) === 2 ? 2 : 1;
        const oraInizioEsatta = formattaOrario(
          estraiCampoTesto(riga, ['oraSlot', 'ora_slot', 'ora', 'orario'])
        );
        const oraFineEsatta = formattaOrario(
          estraiCampoTesto(riga, ['oraFineSlot', 'ora_fine_slot', 'oraFine', 'ora_fine'])
        );
        const rawColore = estraiCampoTesto(riga, [
          'colorePastello',
          'colore_team',
          'coloreTeam',
          'colore',
        ]);
        const coloreValido =
          normalizzaColorePalette(rawColore) ||
          PALETTE_COLORI_SQUADRE[idx % PALETTE_COLORI_SQUADRE.length].hex;

        return {
          id: riga.id ? String(riga.id) : `assoc-${idx}`,
          assegnazioneId: estraiCampoTesto(riga, ['assegnazioneId', 'assegnazione_id']),
          oraSlot: oraInizioEsatta,
          oraFineSlot: oraFineEsatta || undefined,
          teamId: estraiCampoTesto(riga, ['teamId', 'team_id']),
          teamNome: estraiCampoTesto(riga, ['teamNome', 'team_nome', 'squadra', 'nome']),
          campo: campoVal,
          coloreTeam: coloreValido,
          noteAllenamento: estraiCampoTesto(riga, ['note', 'note_allenamento']),
        };
      })
      .filter((item) => item.assegnazioneId !== '' && item.teamNome !== '');

    setAssociazioniAllenamenti(mappate);
  }
