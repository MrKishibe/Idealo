import $ from 'jquery';
import { lenguajeDataTableEs } from './helpers/datatable-espanol.js';
import { crearMarkupSkeletonDataTable } from './helpers/datatable-skeleton.js';
import { soloLetrasTeclado, soloNumerosTeclado, validarCampoNombrePatron } from './helpers/validaciones.js';
import { successAlert, errorAlert, confirmDeleteAlert } from './helpers/alerts.js';
import { abrirReporteEnPestana } from './helpers/report-viewer.js';

$(function () {
    let tablaDataTable = null;
    let verEliminados = false;
    let bloqueandoValidacion = false;
    let guardandoSolicitud = false;
    let tokenVerificacion = 0;

    const urlModulo = 'index.php?controller=materiaPrima&action=listar';
    const MENSAJE_DUPLICADO = 'La materia prima ya se encuentra registrada.';

    const estadoDuplicados = new Map();
    const timersDebounce = new Map();

    function escaparHTML(texto) {
        return $('<div>').text(texto ?? '').html();
    }

    function obtenerClaveCampo($input) {
        return $input.attr('id') || $input.attr('name') || '';
    }

    function obtenerFeedbackCampo($input) {
        const idCampo = obtenerClaveCampo($input);
        const selector = idCampo ? `.campo-feedback[data-campo="${idCampo}"]` : null;
        let $feedback = selector ? $(selector) : $input.next('.campo-feedback');

        if ($feedback.length > 1) {
            $feedback.slice(1).remove();
            $feedback = $feedback.first();
        }

        if (!$feedback.length) {
            $feedback = $(
                `<div class="campo-feedback invalid-feedback small mt-1"${idCampo ? ` data-campo="${idCampo}"` : ''} style="display:none;"></div>`
            );
            $input.after($feedback);
        } else if (!$feedback.prev().is($input)) {
            $input.after($feedback);
        }

        $input.nextAll('.invalid-feedback, .valid-feedback, .feedback-validacion, .feedback-validación').not($feedback).remove();
        return $feedback;
    }

    function marcarErrorCampo($input, mensaje) {
        if (!$input || !$input.length) return false;
        const $el = $input.first();
        const $feedback = obtenerFeedbackCampo($el);

        $el.removeClass('is-valid').addClass('is-invalid');
        $feedback
            .removeClass('valid-feedback text-success text-muted')
            .addClass('invalid-feedback text-danger d-block')
            .css({
                color: '#dc3545',
                display: 'block'
            })
            .text(mensaje);

        return false;
    }

    function marcarValidoCampo($input, mensaje = '') {
        if (!$input || !$input.length) return true;
        const $el = $input.first();
        const $feedback = obtenerFeedbackCampo($el);

        $el.removeClass('is-invalid').addClass('is-valid');

        if (mensaje) {
            $feedback
                .removeClass('invalid-feedback text-danger text-muted')
                .addClass('valid-feedback text-success d-block')
                .css({
                    color: '#198754',
                    display: 'block'
                })
                .text(mensaje);
        } else {
            $feedback
                .removeClass('invalid-feedback valid-feedback text-danger text-success text-muted d-block')
                .css({
                    color: '',
                    display: 'none'
                })
                .text('');
        }

        return true;
    }

    function marcarVerificandoCampo($input, mensaje = 'Verificando disponibilidad...') {
        if (!$input || !$input.length) return true;
        const $el = $input.first();
        const $feedback = obtenerFeedbackCampo($el);

        $el.removeClass('is-invalid is-valid');
        $feedback
            .removeClass('invalid-feedback valid-feedback text-danger text-success')
            .addClass('text-muted small d-block')
            .css({
                color: '#6c757d',
                display: 'block'
            })
            .text(mensaje);

        return true;
    }

    function limpiarEstadoCampo($input) {
        if (!$input || !$input.length) return;
        $input.each(function () {
            const $el = $(this);
            const idCampo = obtenerClaveCampo($el);
            $el.removeClass('is-invalid is-valid');

            if (idCampo) {
                if (timersDebounce.has(idCampo)) {
                    clearTimeout(timersDebounce.get(idCampo));
                    timersDebounce.delete(idCampo);
                }
                estadoDuplicados.delete(idCampo);

                const $matches = $(`.campo-feedback[data-campo="${idCampo}"]`);
                if ($matches.length > 1) {
                    $matches.slice(1).remove();
                }
                $matches.first()
                    .removeClass('invalid-feedback valid-feedback text-danger text-success text-muted d-block')
                    .css({
                        color: '',
                        display: 'none'
                    })
                    .text('');
            }
            $el.nextAll('.campo-feedback, .invalid-feedback, .valid-feedback, .feedback-validacion, .feedback-validación').remove();
        });
    }

    function limpiarFormularioModal(formSelector) {
        if (!formSelector || !$(formSelector).length) return;
        tokenVerificacion++;
        const $form = $(formSelector);
        $form.trigger('reset');
        $form.find('input, select, textarea').each(function () {
            limpiarEstadoCampo($(this));
        });
    }

    function obtenerInstanciaModal(selectorModal) {
        const $modal = $(selectorModal);
        if (!$modal.length) return null;
        return bootstrap.Modal.getOrCreateInstance($modal.get(0));
    }

    function ocultarModal(selectorModal) {
        const $modal = $(selectorModal);
        if (!$modal.length) return;
        const instancia = bootstrap.Modal.getInstance($modal.get(0));
        if (instancia) {
            instancia.hide();
        }
    }

    // ==========================================
    // 1. AJAX PARA CARGAR TIPOS (GET)
    // ==========================================
    async function cargarTiposActivos() {
        return await $.ajax({
            url: `${urlModulo}&ajax=tipos_activos`,
            type: 'GET',
            dataType: 'json'
        });
    }

    async function llenarSelectTipos() {
        try {
            const respuesta = await cargarTiposActivos();
            const opciones = '<option value="">Seleccione un tipo...</option>';
            $('#id_tipo_materia_prima, #edit_activo_id_tipo, #edit_inactivo_id_tipo').empty().append(opciones);

            if (respuesta && Array.isArray(respuesta.tipos)) {
                respuesta.tipos.forEach(function (tipo) {
                    const opcion = `<option value="${tipo.id_tipo_materia_prima}">${escaparHTML(tipo.nombre_de_material)}</option>`;
                    $('#id_tipo_materia_prima, #edit_activo_id_tipo, #edit_inactivo_id_tipo').append(opcion);
                });
            }
        } catch (error) {
            console.error('Error al cargar tipos de materia prima:', error);
        }
    }

    // ==========================================
    // VALIDACIONES EN TIEMPO REAL Y DUPLICADOS
    // ==========================================
    function esFormatoNombreMateriaValido(valor) {
        if (!valor || valor.length < 3 || valor.length > 100) {
            return false;
        }
        return /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s\-\(\)\.\/]{3,100}$/.test(valor);
    }

    function obtenerIdExcluirPorInput($input) {
        if ($input.is('#edit_activo_nombre')) {
            const id = parseInt($('#edit_activo_id').val() || '0', 10);
            return Number.isFinite(id) && id > 0 ? id : 0;
        }
        if ($input.is('#edit_inactivo_nombre')) {
            const id = parseInt($('#edit_inactivo_id').val() || '0', 10);
            return Number.isFinite(id) && id > 0 ? id : 0;
        }
        return 0;
    }

    function consultarDuplicadoAjax(nombre, idExcluir = 0) {
        const params = { ajax: 'verificar_duplicado', nombre };
        if (idExcluir > 0) {
            params.id_accion = idExcluir;
        }

        return $.ajax({
            url: urlModulo,
            type: 'GET',
            data: params,
            dataType: 'json'
        });
    }

    function programarVerificacionDuplicado($input) {
        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        if (!clave) return;

        if (timersDebounce.has(clave)) {
            clearTimeout(timersDebounce.get(clave));
        }

        const valor = String($el.val() || '').trim();
        if (!esFormatoNombreMateriaValido(valor)) {
            estadoDuplicados.set(clave, { valor, duplicado: false, verificado: true });
            return;
        }

        const idExcluir = obtenerIdExcluirPorInput($el);
        const miToken = ++tokenVerificacion;

        estadoDuplicados.set(clave, { valor, duplicado: false, verificado: false });
        marcarVerificandoCampo($el, 'Verificando disponibilidad...');

        const timerId = setTimeout(async function () {
            if (bloqueandoValidacion) return;

            const valorActual = String($el.val() || '').trim();
            if (valorActual !== valor) return;

            try {
                const resp = await consultarDuplicadoAjax(valorActual, idExcluir);
                if (bloqueandoValidacion || miToken !== tokenVerificacion) return;

                const valorEnMomento = String($el.val() || '').trim();
                if (valorEnMomento !== valorActual) return;

                if (!valorEnMomento) {
                    marcarErrorCampo($el, 'El nombre de la materia prima es obligatorio.');
                    return;
                }

                if (!esFormatoNombreMateriaValido(valorEnMomento)) {
                    marcarErrorCampo($el, 'Solo se permiten letras, números, espacios y los caracteres - ( ) . /.');
                    return;
                }

                const esDuplicado = Boolean(resp && resp.success && resp.duplicado);
                estadoDuplicados.set(clave, {
                    valor: valorActual,
                    duplicado: esDuplicado,
                    verificado: true
                });

                if (esDuplicado) {
                    marcarErrorCampo($el, resp.message || MENSAJE_DUPLICADO);
                } else {
                    marcarValidoCampo($el, 'Nombre disponible');
                }
            } catch (err) {
                if (miToken === tokenVerificacion && String($el.val() || '').trim() === valor) {
                    estadoDuplicados.set(clave, { valor, duplicado: false, verificado: true });
                    marcarValidoCampo($el);
                }
            }
        }, 350);

        timersDebounce.set(clave, timerId);
    }

    function validarNombreMateria($input, verificarServidor = true) {
        if (!$input || !$input.length) return false;
        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        const valor = String($el.val() || '').trim();

        if (!valor) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            if (clave) estadoDuplicados.delete(clave);
            return marcarErrorCampo($el, 'El nombre de la materia prima es obligatorio.');
        }
        if (valor.length < 3) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            return marcarErrorCampo($el, `Faltan caracteres: mínimo 3 (actual: ${valor.length}).`);
        }
        if (valor.length > 100) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            return marcarErrorCampo($el, 'Máximo 100 caracteres permitidos.');
        }

        const esValidoHelper = typeof validarCampoNombrePatron === 'function'
            ? validarCampoNombrePatron($el, 'nombre', 'El nombre debe tener entre 3 y 100 caracteres.')
            : /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s\-\(\)\.\/]{3,100}$/.test(valor);

        if (!esValidoHelper || !esFormatoNombreMateriaValido(valor)) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            return marcarErrorCampo($el, 'Solo se permiten letras, números, espacios y los caracteres - ( ) . /. ');
        }

        const cached = clave ? estadoDuplicados.get(clave) : null;
        if (cached && cached.valor === valor && cached.verificado) {
            if (cached.duplicado) {
                return marcarErrorCampo($el, MENSAJE_DUPLICADO);
            }
            return marcarValidoCampo($el, 'Nombre disponible');
        }

        marcarValidoCampo($el);
        if (verificarServidor) {
            programarVerificacionDuplicado($el);
        }
        return true;
    }

    async function validarNombreAntesDeEnviar($input) {
        if (!validarNombreMateria($input, false)) {
            return false;
        }

        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        const valor = String($el.val() || '').trim();
        const idExcluir = obtenerIdExcluirPorInput($el);

        if (clave && timersDebounce.has(clave)) {
            clearTimeout(timersDebounce.get(clave));
            timersDebounce.delete(clave);
        }

        const miToken = ++tokenVerificacion;
        marcarVerificandoCampo($el, 'Verificando duplicados...');

        try {
            const resp = await consultarDuplicadoAjax(valor, idExcluir);
            if (miToken !== tokenVerificacion) return false;

            const esDuplicado = Boolean(resp && resp.success && resp.duplicado);
            if (clave) {
                estadoDuplicados.set(clave, { valor, duplicado: esDuplicado, verificado: true });
            }

            if (esDuplicado) {
                return marcarErrorCampo($el, resp.message || MENSAJE_DUPLICADO);
            }

            return marcarValidoCampo($el, 'Nombre disponible');
        } catch (err) {
            return marcarValidoCampo($el);
        }
    }

    function validarSelectRequerido($select, mensajeError) {
        const valor = String($select.val() || '').trim();
        if (!valor) {
            return marcarErrorCampo($select, mensajeError);
        }
        return marcarValidoCampo($select);
    }

    function validarCostoUnitario($input) {
        const raw = String($input.val() || '').trim();
        if (!raw) {
            return marcarErrorCampo($input, 'El costo unitario es obligatorio.');
        }

        const numero = Number(raw);
        if (!Number.isFinite(numero) || numero < 0) {
            return marcarErrorCampo($input, 'El costo debe ser un número mayor o igual a 0.');
        }

        return marcarValidoCampo($input);
    }

    function validarStockEntero($input, mensajeError) {
        const valor = String($input.val() || '').trim();
        if (!valor || !/^\d+$/.test(valor)) {
            return marcarErrorCampo($input, mensajeError);
        }
        return marcarValidoCampo($input, 'Campo válido');
    }

    const formulariosConfig = {
        registro: {
            form: '#formMateriaPrima',
            nombre: '#nombre_materia_prima',
            tipo: '#id_tipo_materia_prima',
            costo: '#costo_unitario',
            stockActual: '#stock_actual',
            stockMinimo: '#stock_minimo',
            unidad: '#unidad_de_medida'
        },
        editarActivo: {
            form: '#formEditarActivo',
            nombre: '#edit_activo_nombre',
            tipo: '#edit_activo_id_tipo',
            costo: '#edit_activo_costo',
            stockActual: '#edit_activo_stock_actual',
            stockMinimo: '#edit_activo_stock_minimo',
            unidad: '#edit_activo_unidad'
        },
        editarInactivo: {
            form: '#formEditarInactivo',
            nombre: '#edit_inactivo_nombre',
            tipo: '#edit_inactivo_id_tipo',
            costo: '#edit_inactivo_costo',
            stockActual: '#edit_inactivo_stock_actual',
            stockMinimo: '#edit_inactivo_stock_minimo',
            unidad: '#edit_inactivo_unidad'
        }
    };

    function validarCamposSincronos(config) {
        const vTipo = validarSelectRequerido($(config.tipo), 'Seleccione un tipo de materia prima.');
        const vCosto = validarCostoUnitario($(config.costo));
        const vStockAct = validarStockEntero($(config.stockActual), 'El stock actual debe ser un número entero mayor o igual a 0.');
        const vStockMin = validarStockEntero($(config.stockMinimo), 'El stock mínimo debe ser un número entero mayor o igual a 0.');
        const vUnidad = validarSelectRequerido($(config.unidad), 'Seleccione una unidad de medida.');

        return vTipo && vCosto && vStockAct && vStockMin && vUnidad;
    }

    function vincularValidacionTiempoReal(config) {
        $(config.nombre).on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarNombreMateria($(this), true);
        });

        $(config.tipo).on('change blur', function () {
            if (bloqueandoValidacion) return;
            validarSelectRequerido($(this), 'Seleccione un tipo de materia prima.');
        });

        $(config.costo).on('input blur', function () {
            if (bloqueandoValidacion) return;
            validarCostoUnitario($(this));
        });

        $(config.stockActual).on('input blur', function () {
            if (bloqueandoValidacion) return;
            validarStockEntero($(this), 'El stock actual debe ser un número entero mayor o igual a 0.');
        });

        $(config.stockMinimo).on('input blur', function () {
            if (bloqueandoValidacion) return;
            validarStockEntero($(this), 'El stock mínimo debe ser un número entero mayor o igual a 0.');
        });

        $(config.unidad).on('change blur', function () {
            if (bloqueandoValidacion) return;
            validarSelectRequerido($(this), 'Seleccione una unidad de medida.');
        });
    }

    vincularValidacionTiempoReal(formulariosConfig.registro);
    vincularValidacionTiempoReal(formulariosConfig.editarActivo);
    vincularValidacionTiempoReal(formulariosConfig.editarInactivo);

    // ==========================================
    // INICIALIZACIÓN DEL DATATABLE CON ORDEN
    // ==========================================
    function inicializarDataTable() {
        if ($.fn.DataTable.isDataTable('#tablaMateriaPrima')) {
            tablaDataTable.destroy();
        }

        const estadoFiltro = verEliminados ? 'Inactivo' : 'Activo';

        tablaDataTable = $('#tablaMateriaPrima').DataTable({
            processing: true,
            language: {
                ...lenguajeDataTableEs,
                processing: crearMarkupSkeletonDataTable($('#tablaMateriaPrima thead th').length)
            },
            pageLength: 10,
            responsive: true,
            ordering: true,
            order: [[0, 'asc']],
            dom: '<"row mb-3"<"col-md-6"l><"col-md-6 text-end"f>>rt<"row mt-3"<"col-md-6"i><"col-md-6"p>>',
            ajax: {
                url: `${urlModulo}&ajax=listar`,
                method: 'GET',
                data: { Consultar: 'yes' },
                dataSrc: function (json) {
                    let materiasPrimas = [];
                    if (json && Array.isArray(json.materias_primas)) {
                        materiasPrimas = json.materias_primas;
                    }
                    return materiasPrimas.filter(mp => mp.status_materia_prima === estadoFiltro);
                }
            },
            columns: [
                {
                    data: 'nombre_materia_prima',
                    type: 'string',
                    className: 'fw-bold',
                    render: function (data) {
                        return escaparHTML(data);
                    }
                },
                {
                    data: 'nombre_de_material',
                    type: 'string',
                    render: function (data) {
                        return escaparHTML(data || 'Sin tipo');
                    }
                },
                {
                    data: 'costo_unitario',
                    type: 'num',
                    render: function (data) {
                        return Number(data || 0).toFixed(2);
                    }
                },
                {
                    data: 'stock_actual',
                    type: 'num',
                    render: function (data, type, row) {
                        return `${parseInt(data || 0, 10)} ${escaparHTML(row.unidad_de_medida)}`;
                    }
                },
                {
                    data: 'stock_minimo',
                    type: 'num',
                    render: function (data, type, row) {
                        return `${parseInt(data || 0, 10)} ${escaparHTML(row.unidad_de_medida)}`;
                    }
                },
                {
                    data: 'status_materia_prima',
                    type: 'string',
                    render: function (data) {
                        return data === 'Activo'
                            ? '<span class="badge bg-success">Activo</span>'
                            : '<span class="badge bg-danger">Inactivo</span>';
                    }
                },
                {
                    data: null,
                    orderable: false,
                    searchable: false,
                    render: function (data) {
                        const id = data.id_materia_prima;
                        const nombre = escaparHTML(data.nombre_materia_prima);
                        const tipo = data.id_tipo_materia_prima;
                        const costo = data.costo_unitario;
                        const stockActual = parseInt(data.stock_actual || 0, 10);
                        const stockMinimo = parseInt(data.stock_minimo || 0, 10);
                        const unidad = escaparHTML(data.unidad_de_medida);
                        const estado = data.status_materia_prima;

                        let acciones = '';

                        if (estado === 'Activo') {
                            acciones = `
                                <button type="button" class="btn btn-sm btn-outline-primary btnEditarActivo me-1"
                                    data-id="${id}"
                                    data-nombre="${nombre}"
                                    data-id-tipo="${tipo}"
                                    data-costo="${costo}"
                                    data-stock-actual="${stockActual}"
                                    data-stock-minimo="${stockMinimo}"
                                    data-unidad="${unidad}">
                                    <i class="bi bi-pencil-square"></i>
                                </button>
                                <button type="button" class="btn btn-sm btn-outline-danger btnCambiarEstado"
                                    data-id="${id}"
                                    data-nombre="${nombre}">
                                    <i class="bi bi-trash3-fill"></i>
                                </button>
                            `;
                        } else {
                            acciones = `
                                <button type="button" class="btn btn-sm btn-outline-warning btnEditarInactivo"
                                    data-id="${id}"
                                    data-nombre="${nombre}"
                                    data-id-tipo="${tipo}"
                                    data-costo="${costo}"
                                    data-stock-actual="${stockActual}"
                                    data-stock-minimo="${stockMinimo}"
                                    data-unidad="${unidad}"
                                    data-estado="${estado}">
                                    <i class="bi bi-pencil-square"></i>
                                </button>
                            `;
                        }
                        return `<div class="text-center">${acciones}</div>`;
                    }
                }
            ]
        });
    }

    function recargarTabla() {
        if (tablaDataTable) {
            tablaDataTable.ajax.reload(null, false);
        } else {
            inicializarDataTable();
        }
    }

    $('#btnAlternarEstado').on('click', function () {
        verEliminados = !verEliminados;
        if (verEliminados) {
            $(this).removeClass('btn-outline-secondary').addClass('btn-secondary');
            $('#txtBotonEstado').text('Ver Activos');
            $('#iconoEstado').removeClass('bi-eye-slash-fill').addClass('bi-eye-fill');
            $('#tituloVista').text('Materias Primas Inhabilitadas');
        } else {
            $(this).removeClass('btn-secondary').addClass('btn-outline-secondary');
            $('#txtBotonEstado').text('Ver inhabilitados');
            $('#iconoEstado').removeClass('bi-eye-fill').addClass('bi-eye-slash-fill');
            $('#tituloVista').text('Materia Prima');
        }
        inicializarDataTable();
    });

    $('#modalRegistrarMateriaPrima').on('show.bs.modal', async function () {
        bloqueandoValidacion = false;
        limpiarFormularioModal('#formMateriaPrima');
        if ($('#id_tipo_materia_prima option').length <= 1) {
            await llenarSelectTipos();
        }
    });

    $('#modalReporteMateria').on('show.bs.modal', async function () {
        try {
            const respuesta = await cargarTiposActivos();
            const select = $('#tipoReporteSelect');
            select.find('option:not([value="todos"])').remove();

            if (respuesta && Array.isArray(respuesta.tipos)) {
                respuesta.tipos.forEach(function (tipo) {
                    const opcion = `<option value="${tipo.id_tipo_materia_prima}">${escaparHTML(tipo.nombre_de_material)}</option>`;
                    select.append(opcion);
                });
            }
        } catch (error) {
            console.error('Error al cargar tipos en reporte:', error);
        }
    });

    // Restricciones de teclado modulares
    $(document).on('keydown', '#nombre_materia_prima, #edit_activo_nombre, #edit_inactivo_nombre', soloLetrasTeclado);
    $(document).on('keydown', '#costo_unitario, #edit_activo_costo, #edit_inactivo_costo', soloNumerosTeclado);

    // Bloqueo estricto de solo números enteros en Stock (teclado y pegado)
    const selectoresStockEntero = '#stock_actual, #stock_minimo, #edit_activo_stock_actual, #edit_activo_stock_minimo, #edit_inactivo_stock_actual, #edit_inactivo_stock_minimo, #valor_stock_actual_reporte, #valor_stock_minimo_reporte';

    $(document).on('keydown', selectoresStockEntero, function (e) {
        const teclasPermitidas = [8, 9, 13, 27, 35, 36, 37, 38, 39, 40, 46];
        if (teclasPermitidas.includes(e.keyCode) || ((e.ctrlKey || e.metaKey) && [65, 67, 86, 88].includes(e.keyCode))) {
            return;
        }
        if (!/^[0-9]$/.test(e.key)) {
            e.preventDefault();
        }
    });

    $(document).on('input paste', selectoresStockEntero, function () {
        const valLimpio = String($(this).val() || '').replace(/[^0-9]/g, '');
        if ($(this).val() !== valLimpio) {
            $(this).val(valLimpio);
        }
    });

    // Limpieza explícita al hacer clic en cancelar o cerrar
    $(document).on('click', '.btn-cancelar-modal, button:contains("Cancelar")', function () {
        bloqueandoValidacion = true;
        const $modal = $(this).closest('.modal');
        const formId = $modal.find('form').attr('id');
        if (formId) {
            limpiarFormularioModal('#' + formId);
        }
        bloqueandoValidacion = false;
    });

    // ==========================================
    // 2. AJAX PARA REGISTRAR (POST)
    // ==========================================
    async function ejecutarRegistro() {
        if (guardandoSolicitud) return;

        const cfg = formulariosConfig.registro;
        const inputNombre = $(cfg.nombre);
        const selectTipo = $(cfg.tipo);
        const inputCosto = $(cfg.costo);
        const inputStockActual = $(cfg.stockActual);
        const inputStockMinimo = $(cfg.stockMinimo);
        const selectUnidad = $(cfg.unidad);

        const vNombre = await validarNombreAntesDeEnviar(inputNombre);
        const vResto = validarCamposSincronos(cfg);

        if (!vNombre || !vResto) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        guardandoSolicitud = true;
        bloqueandoValidacion = true;

        try {
            const respuesta = await $.ajax({
                url: urlModulo,
                type: 'POST',
                data: {
                    nombre: String(inputNombre.val() || '').trim(),
                    id_tipo_materia_prima: selectTipo.val(),
                    costo_unitario: String(inputCosto.val() || '').trim(),
                    stock_actual: parseInt(String(inputStockActual.val() || '').trim(), 10),
                    stock_minimo: parseInt(String(inputStockMinimo.val() || '').trim(), 10),
                    unidad_de_medida: selectUnidad.val()
                },
                dataType: 'json'
            });

            if (respuesta.success) {
                limpiarFormularioModal(cfg.form);
                ocultarModal('#modalRegistrarMateriaPrima');
                recargarTabla();
                await successAlert('Completado', respuesta.message);
            } else {
                const msg = String(respuesta.message || '');
                if (msg.toLowerCase().includes('nombre') || msg.toLowerCase().includes('registrada')) {
                    const clave = obtenerClaveCampo(inputNombre);
                    const valor = String(inputNombre.val() || '').trim();
                    if (clave && msg.toLowerCase().includes('registrada')) {
                        estadoDuplicados.set(clave, { valor, duplicado: true, verificado: true });
                    }
                    marcarErrorCampo(inputNombre, msg);
                }
                await errorAlert('Error', msg);
            }
        } catch (error) {
            await errorAlert('Error', 'Error de comunicación con el servidor.');
        } finally {
            bloqueandoValidacion = false;
            guardandoSolicitud = false;
        }
    }

    $('#btnEnvio').on('click', async function (e) {
        e.preventDefault();
        await ejecutarRegistro();
    });

    $('body').on('click', '.btnEditarActivo', async function () {
        bloqueandoValidacion = false;
        limpiarFormularioModal('#formEditarActivo');
        $('#edit_activo_id').val($(this).data('id'));
        $('#edit_activo_nombre').val($(this).data('nombre'));
        $('#edit_activo_costo').val($(this).data('costo'));
        $('#edit_activo_stock_actual').val(parseInt($(this).data('stock-actual'), 10));
        $('#edit_activo_stock_minimo').val(parseInt($(this).data('stock-minimo'), 10));
        $('#edit_activo_unidad').val($(this).data('unidad'));

        await llenarSelectTipos();
        $('#edit_activo_id_tipo').val($(this).data('id-tipo'));
        obtenerInstanciaModal('#modalEditarActivo')?.show();
    });

    $('body').on('click', '.btnEditarInactivo', async function () {
        bloqueandoValidacion = false;
        limpiarFormularioModal('#formEditarInactivo');
        $('#edit_inactivo_id').val($(this).data('id'));
        $('#edit_inactivo_nombre').val($(this).data('nombre'));
        $('#edit_inactivo_costo').val($(this).data('costo'));
        $('#edit_inactivo_stock_actual').val(parseInt($(this).data('stock-actual'), 10));
        $('#edit_inactivo_stock_minimo').val(parseInt($(this).data('stock-minimo'), 10));
        $('#edit_inactivo_unidad').val($(this).data('unidad'));
        $('#edit_inactivo_estado').val($(this).data('estado') || 'Inactivo');

        await llenarSelectTipos();
        $('#edit_inactivo_id_tipo').val($(this).data('id-tipo'));
        obtenerInstanciaModal('#modalEditarInactivo')?.show();
    });

    // ==========================================
    // 3. AJAX PARA EDITAR (POST)
    // ==========================================
    async function enviarEdicion(id, cfg, estadoModal, selectorModal) {
        if (guardandoSolicitud) return;

        const inputNombre = $(cfg.nombre);
        const selectTipo = $(cfg.tipo);
        const inputCosto = $(cfg.costo);
        const inputStockActual = $(cfg.stockActual);
        const inputStockMinimo = $(cfg.stockMinimo);
        const selectUnidad = $(cfg.unidad);

        const vNombre = await validarNombreAntesDeEnviar(inputNombre);
        const vResto = validarCamposSincronos(cfg);

        if (!vNombre || !vResto) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        guardandoSolicitud = true;
        bloqueandoValidacion = true;

        try {
            const respuesta = await $.ajax({
                url: urlModulo,
                type: 'POST',
                data: {
                    id_accion: id,
                    nuevo_estado: estadoModal,
                    nombre: String(inputNombre.val() || '').trim(),
                    id_tipo_materia_prima: selectTipo.val(),
                    costo_unitario: String(inputCosto.val() || '').trim(),
                    stock_actual: parseInt(String(inputStockActual.val() || '').trim(), 10),
                    stock_minimo: parseInt(String(inputStockMinimo.val() || '').trim(), 10),
                    unidad_de_medida: selectUnidad.val()
                },
                dataType: 'json'
            });

            if (respuesta.success) {
                limpiarFormularioModal(cfg.form);
                ocultarModal(selectorModal);
                recargarTabla();
                await successAlert('Actualizado', respuesta.message);
            } else {
                const msg = String(respuesta.message || '');
                if (msg.toLowerCase().includes('nombre') || msg.toLowerCase().includes('registrada')) {
                    const clave = obtenerClaveCampo(inputNombre);
                    const valor = String(inputNombre.val() || '').trim();
                    if (clave && msg.toLowerCase().includes('registrada')) {
                        estadoDuplicados.set(clave, { valor, duplicado: true, verificado: true });
                    }
                    marcarErrorCampo(inputNombre, msg);
                }
                await errorAlert('Error', msg);
            }
        } catch (error) {
            await errorAlert('Error', 'No se pudo actualizar el registro.');
        } finally {
            bloqueandoValidacion = false;
            guardandoSolicitud = false;
        }
    }

    $('#btnGuardarEdicionActivo').on('click', async function (e) {
        e.preventDefault();
        await enviarEdicion(
            $('#edit_activo_id').val(),
            formulariosConfig.editarActivo,
            'Activo',
            '#modalEditarActivo'
        );
    });

    $('#btnGuardarEdicionInactivo').on('click', async function (e) {
        e.preventDefault();
        await enviarEdicion(
            $('#edit_inactivo_id').val(),
            formulariosConfig.editarInactivo,
            $('#edit_inactivo_estado').val(),
            '#modalEditarInactivo'
        );
    });

    // Evitar que Enter dentro de inputs de los modales dispare submit nativo o salga de la vista
    $(document).on('keydown', '#modalRegistrarMateriaPrima input, #modalEditarActivo input, #modalEditarInactivo input', async function (e) {
        if (e.key === 'Enter' || e.which === 13) {
            e.preventDefault();
            e.stopPropagation();

            if ($(this).closest('#modalRegistrarMateriaPrima').length) {
                await ejecutarRegistro();
            } else if ($(this).closest('#modalEditarActivo').length) {
                await enviarEdicion(
                    $('#edit_activo_id').val(),
                    formulariosConfig.editarActivo,
                    'Activo',
                    '#modalEditarActivo'
                );
            } else if ($(this).closest('#modalEditarInactivo').length) {
                await enviarEdicion(
                    $('#edit_inactivo_id').val(),
                    formulariosConfig.editarInactivo,
                    $('#edit_inactivo_estado').val(),
                    '#modalEditarInactivo'
                );
            }
        }
    });

    $(document).on('submit', '#formMateriaPrima, #formEditarActivo, #formEditarInactivo', async function (e) {
        e.preventDefault();
        if ($(this).is('#formMateriaPrima')) {
            await ejecutarRegistro();
        } else if ($(this).is('#formEditarActivo')) {
            await enviarEdicion(
                $('#edit_activo_id').val(),
                formulariosConfig.editarActivo,
                'Activo',
                '#modalEditarActivo'
            );
        } else if ($(this).is('#formEditarInactivo')) {
            await enviarEdicion(
                $('#edit_inactivo_id').val(),
                formulariosConfig.editarInactivo,
                $('#edit_inactivo_estado').val(),
                '#modalEditarInactivo'
            );
        }
    });

    // ==========================================
    // 4. AJAX PARA INHABILITAR (POST)
    // ==========================================
    $('body').on('click', '.btnCambiarEstado', function () {
        const id = $(this).data('id');

        confirmDeleteAlert(async () => {
            try {
                const respuesta = await $.ajax({
                    url: urlModulo,
                    type: 'POST',
                    data: {
                        id_accion: id,
                        nuevo_estado: 'Inactivo'
                    },
                    dataType: 'json'
                });

                if (respuesta.success) {
                    await successAlert('Inhabilitado', respuesta.message);
                    recargarTabla();
                } else {
                    await errorAlert('Error', respuesta.message);
                }
            } catch (error) {
                await errorAlert('Error', 'No se pudo inhabilitar el registro.');
            }
        });
    });

    $(document).on('submit', '#formReporteMateria', function (e) {
        e.preventDefault();
        e.stopPropagation();

        const $form = $(this);
        const estadoReporteSelect = $('#estadoReporteSelect').val();
        let idsFiltrados = [];

        if (tablaDataTable && estadoReporteSelect === 'Activo') {
            const datosFiltrados = tablaDataTable.rows({ search: 'applied' }).data().toArray();
            idsFiltrados = datosFiltrados.map(mp => mp.id_materia_prima);
        }

        const queryString = $.param({
            accion: 'generar_reporte',
            estado_reporte: $form.find('[name="estado_reporte"]').val() || estadoReporteSelect || 'todos',
            tipo_reporte: $form.find('[name="tipo_reporte"]').val() || $('#tipoReporteSelect').val() || 'todos',
            operador_costo: $form.find('[name="operador_costo"]').val() || '',
            valor_costo: $form.find('[name="valor_costo"]').val() || '',
            operador_stock_actual: $form.find('[name="operador_stock_actual"]').val() || '',
            valor_stock_actual: $form.find('[name="valor_stock_actual"]').val() || '',
            operador_stock_minimo: $form.find('[name="operador_stock_minimo"]').val() || '',
            valor_stock_minimo: $form.find('[name="valor_stock_minimo"]').val() || '',
            ids_filtrados: JSON.stringify(idsFiltrados)
        });

        const pestanaReporte = abrirReporteEnPestana(`${urlModulo}&${queryString}`);
        if (!pestanaReporte) {
            errorAlert('Ventana bloqueada', 'Permite las ventanas emergentes para abrir el reporte.');
            return;
        }

        ocultarModal('#modalReporteMateria');
    });

    // Carga inicial
    inicializarDataTable();
});
