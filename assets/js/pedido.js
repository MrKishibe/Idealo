import $ from 'jquery';
import { lenguajeDataTableEs } from './helpers/datatable-espanol.js';
import { crearMarkupSkeletonDataTable } from './helpers/datatable-skeleton.js';
import { successAlert, errorAlert, confirmDeleteAlert } from './helpers/alerts.js';
import { abrirReporteEnPestana } from './helpers/report-viewer.js';
import { soloNumerosTeclado } from './helpers/validaciones.js';

$(document).ready(function () {
    const BASE_URL = 'index.php?controller=pedido';

    const $form = $('#formPedido');
    const $modalPedidoElement = $('#modalPedido');
    const $modalDetalleElement = $('#modalDetallePedido');
    const $modalReportePedidoElement = $('#modalReportePedido');

    const $idProducto = $('#idProducto');
    const $idCliente = $('#idCliente');
    const $filtroColor = $('#filtroColor');
    const $idProductoCaracteristica = $('#idProductoCaracteristica');
    const $estadoPedido = $('#estadoPedido');
    const $btnNuevoPedido = $('#btnNuevoPedido');
    const $btnAlternarEstado = $('#btnAlternarEstado');
    const $btnGenerarReporte = $('#btnGenerarReporte');
    const $formReportePedido = $('#formReportePedido');

    if (
        !$form.length ||
        !$modalPedidoElement.length ||
        !$modalDetalleElement.length ||
        !$idProducto.length ||
        !$filtroColor.length ||
        !$idProductoCaracteristica.length ||
        !$estadoPedido.length
    ) {
        console.error('Faltan elementos HTML requeridos.');
        return;
    }

    const modalPedido = bootstrap.Modal.getOrCreateInstance($modalPedidoElement[0]);
    const modalDetalle = bootstrap.Modal.getOrCreateInstance($modalDetalleElement[0]);
    const modalReportePedido = $modalReportePedidoElement.length
        ? bootstrap.Modal.getOrCreateInstance($modalReportePedidoElement[0])
        : null;

    let modalVariantes = null;

    let tablaPedidos = null;
    let verInhabilitados = false;
    let silenciarCambioProducto = false;
    let bloqueandoValidacion = false;
    let silenciarValidacionVariantes = false;

    let catalogoMateriasPrimas = [];
    let materialesSeleccionados = [];

    // Estado para selección múltiple de colores y tallas (variantes)
    let catalogoColoresProducto = [];
    let coloresSeleccionados = [];
    let catalogoTallasPorColor = [];
    let variantesSeleccionadas = [];

    function escaparHtml(valor) {
        return $('<div>').text(valor ?? '').html();
    }

    function obtenerFiltro() {
        return verInhabilitados ? 'inhabilitados' : 'activos';
    }

    function formatearDecimal(valor) {
        const num = Number(valor);
        return Number.isFinite(num) ? num.toFixed(2) : '0.00';
    }

    function normalizarTexto(texto) {
        return (texto ?? '')
            .toString()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
    }

    // Normalizar búsqueda en DataTables para ignorar acentos y mayúsculas
    if ($.fn.dataTable && $.fn.dataTable.ext && $.fn.dataTable.ext.type) {
        $.fn.dataTable.ext.type.search.string = function (data) {
            if (!data) return '';
            return typeof data === 'string'
                ? normalizarTexto(data.replace(/<[^>]*>/g, ' '))
                : normalizarTexto(String(data));
        };
    }

    // ==========================================
    // CONTROLES DE COLORES Y MODAL DE TALLAS/VARIANTES
    // ==========================================
    function asegurarModalVariantes() {
        if (!$('#modalVariantesPedido').length) {
            const modalHtml = `
                <div class="modal fade" id="modalVariantesPedido" tabindex="-1" aria-labelledby="tituloModalVariantes" aria-hidden="true">
                    <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
                        <div class="modal-content">
                            <div class="modal-header">
                                <h5 class="modal-title" id="tituloModalVariantes">
                                    <i class="bi bi-rulers me-2"></i>Seleccionar Tallas y Cantidades
                                </h5>
                                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
                            </div>
                            <div class="modal-body">
                                <div class="mb-3 position-relative">
                                    <label for="buscarTallaMultiple" class="form-label small fw-semibold mb-1">Buscar variante disponible</label>
                                    <input type="text" id="buscarTallaMultiple" class="form-control form-control-sm" placeholder="Buscar por talla, color, prenda o material..." autocomplete="off">
                                    <div id="listaTallasMultiple" class="list-group position-absolute w-100 shadow-sm bg-white border mt-1" style="max-height: 220px; overflow-y: auto; z-index: 1070; display: none;"></div>
                                </div>

                                <div class="d-flex justify-content-between align-items-center mb-2">
                                    <span class="small fw-semibold">Variantes seleccionadas</span>
                                    <span class="badge bg-secondary" id="badgeTotalUnidadesVariantes">0 uds.</span>
                                </div>

                                <div class="table-responsive">
                                    <table class="table table-sm table-bordered align-middle mb-0" id="tablaVariantesModal">
                                        <thead class="table-light">
                                            <tr>
                                                <th>Color</th>
                                                <th>Talla</th>
                                                <th>Detalle</th>
                                                <th style="width: 110px;">Cantidad</th>
                                                <th class="text-center" style="width: 52px;">Quitar</th>
                                            </tr>
                                        </thead>
                                        <tbody id="cuerpoTablaVariantesModal"></tbody>
                                    </table>
                                </div>
                            </div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-primary btn-sm" id="btnConfirmarVariantesModal">
                                    <i class="bi bi-check2-circle me-1"></i>Listo
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            $('body').append(modalHtml);
        }

        const elModal = document.getElementById('modalVariantesPedido');
        if (elModal && window.bootstrap && bootstrap.Modal) {
            modalVariantes = bootstrap.Modal.getOrCreateInstance(elModal);
        }
    }

    function asegurarControlesMultiplesColorYTalla() {
        asegurarModalVariantes();

        $filtroColor.hide();
        $idProductoCaracteristica.hide();

        if (!$('#selectorColoresPedido').length) {
            const $contColor = $(`
                <div id="selectorColoresPedido" class="position-relative mt-1">
                    <input type="text" id="buscarColorMultiple" class="form-control form-control-sm" placeholder="Buscar y agregar color..." autocomplete="off" disabled>
                    <div id="listaColoresMultiple" class="list-group position-absolute w-100 shadow-sm bg-white border" style="max-height: 190px; overflow-y: auto; z-index: 1060; display: none;"></div>
                    <div id="chipsColoresSeleccionados" class="d-flex flex-wrap gap-1 mt-2"></div>
                </div>
            `);
            $filtroColor.after($contColor);
        }

        if (!$('#gatilloModalVariantes').length) {
            const $gatillo = $(`
                <div id="gatilloModalVariantes" class="mt-1">
                    <button type="button" id="btnAbrirModalVariantes" class="btn btn-outline-primary btn-sm w-100 d-flex justify-content-between align-items-center" disabled>
                        <span id="resumenVariantesTexto">Seleccione primero un color</span>
                        <i class="bi bi-window-plus ms-2"></i>
                    </button>
                    <div id="resumenVariantesChips" class="d-flex flex-wrap gap-1 mt-2"></div>
                    <div id="inputsOcultosVariantes" class="d-none"></div>
                </div>
            `);
            $idProductoCaracteristica.after($gatillo);
        }
    }

    // ==========================================
    // FEEDBACK VISUAL UNIFICADO EN TIEMPO REAL
    // ==========================================
    function obtenerClaveCampo($input) {
        return $input.attr('id') || $input.attr('name') || '';
    }

    function obtenerFeedbackCampo($input) {
        const clave = obtenerClaveCampo($input);
        const selector = clave ? `.feedback-pedido[data-campo="${clave}"]` : null;
        let $feedback = selector ? $(selector) : $input.next('.feedback-pedido');

        if ($feedback.length > 1) {
            $feedback.slice(1).remove();
            $feedback = $feedback.first();
        }

        let $ancla = $input;
        if (clave === 'filtroColor' && $('#selectorColoresPedido').length) {
            $ancla = $('#selectorColoresPedido');
        } else if (clave === 'idProductoCaracteristica' && $('#gatilloModalVariantes').length) {
            $ancla = $('#gatilloModalVariantes');
        } else if ($input.closest(`#wrapper_${clave}`).length) {
            $ancla = $input.closest(`#wrapper_${clave}`);
        }

        if (!$feedback.length) {
            $feedback = $(
                `<div class="feedback-pedido invalid-feedback small mt-1"${clave ? ` data-campo="${clave}"` : ''} style="display:none;"></div>`
            );
            $ancla.after($feedback);
        } else if (!$feedback.prev().is($ancla)) {
            $ancla.after($feedback);
        }

        $ancla.nextAll('.feedback-pedido, .invalid-feedback, .valid-feedback').not($feedback).remove();
        return $feedback;
    }

    function marcarErrorPedido($input, mensaje) {
        if (!$input || !$input.length) return false;
        const $el = $input.first();
        const $feedback = obtenerFeedbackCampo($el);

        $el.removeClass('is-valid').addClass('is-invalid');
        if (obtenerClaveCampo($el) === 'filtroColor') {
            $('#buscarColorMultiple').removeClass('is-valid').addClass('is-invalid');
        } else if (obtenerClaveCampo($el) === 'idProductoCaracteristica') {
            $('#btnAbrirModalVariantes').removeClass('btn-outline-primary is-valid').addClass('btn-outline-danger is-invalid');
        }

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

    function marcarValidoPedido($input, mensaje = '') {
        if (!$input || !$input.length) return true;
        const $el = $input.first();
        const $feedback = obtenerFeedbackCampo($el);
        const clave = obtenerClaveCampo($el);

        $el.removeClass('is-invalid').addClass('is-valid');
        if (clave === 'filtroColor') {
            $('#buscarColorMultiple').removeClass('is-invalid').addClass('is-valid');
        } else if (clave === 'idProductoCaracteristica') {
            $('#btnAbrirModalVariantes').removeClass('btn-outline-danger is-invalid').addClass('btn-outline-primary is-valid');
        }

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

    function limpiarEstadoPedido($input) {
        if (!$input || !$input.length) return;
        $input.each(function () {
            const $el = $(this);
            const clave = obtenerClaveCampo($el);
            $el.removeClass('is-invalid is-valid');

            if (clave === 'filtroColor') {
                $('#buscarColorMultiple').removeClass('is-invalid is-valid');
            } else if (clave === 'idProductoCaracteristica') {
                $('#btnAbrirModalVariantes').removeClass('btn-outline-danger is-invalid is-valid').addClass('btn-outline-primary');
            }

            if (clave) {
                const $matches = $(`.feedback-pedido[data-campo="${clave}"]`);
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
        });
    }

    function parsearDecimalSeguro(raw) {
        const limpio = String(raw ?? '').trim().replace(',', '.');
        if (limpio === '') return NaN;
        if (!/^\d+(\.\d+)?$/.test(limpio)) return NaN;
        const num = Number(limpio);
        return Number.isFinite(num) ? num : NaN;
    }

    function validarSelectPedido($select, mensajeError) {
        if (!$select || !$select.length) return true;
        if ($select.prop('disabled')) {
            limpiarEstadoPedido($select);
            return true;
        }
        const valor = String($select.val() || '').trim();
        if (!valor) {
            return marcarErrorPedido($select, mensajeError);
        }
        return marcarValidoPedido($select);
    }

    function validarColoresMultiples() {
        if (!$idProducto.val()) {
            limpiarEstadoPedido($filtroColor);
            return true;
        }
        if (!coloresSeleccionados.length) {
            return marcarErrorPedido($filtroColor, 'Seleccione al menos un color.');
        }
        return marcarValidoPedido($filtroColor);
    }

    function validarVariantesMultiples() {
        if (!coloresSeleccionados.length) {
            limpiarEstadoPedido($idProductoCaracteristica);
            return true;
        }
        if (!variantesSeleccionadas.length) {
            return marcarErrorPedido($idProductoCaracteristica, 'Seleccione al menos una talla para los colores elegidos.');
        }
        const cantidadInvalida = variantesSeleccionadas.some(
            v => !/^\d+$/.test(String(v.cantidad ?? '')) || parseInt(v.cantidad, 10) <= 0
        );
        if (cantidadInvalida) {
            return marcarErrorPedido($idProductoCaracteristica, 'Cada talla seleccionada debe tener una cantidad mayor a 0.');
        }
        return marcarValidoPedido($idProductoCaracteristica);
    }

    function validarFechaCreacion() {
        const $fechaCreacion = $('#fechaCreacion');
        if (!$fechaCreacion.length) return true;
        const valor = String($fechaCreacion.val() || '').trim();
        if (!valor) {
            return marcarErrorPedido($fechaCreacion, 'La fecha de creación es obligatoria.');
        }
        return marcarValidoPedido($fechaCreacion);
    }

    function validarFechaEntrega() {
        const $fechaCreacion = $('#fechaCreacion');
        const $fechaEntrega = $('#fechaEntrega');
        if (!$fechaEntrega.length) return true;

        const creacion = String($fechaCreacion.val() || '').trim();
        const entrega = String($fechaEntrega.val() || '').trim();

        if (!entrega) {
            limpiarEstadoPedido($fechaEntrega);
            return true;
        }

        if (creacion && entrega < creacion) {
            return marcarErrorPedido($fechaEntrega, 'La fecha de entrega no puede ser anterior a la fecha de creación.');
        }

        return marcarValidoPedido($fechaEntrega);
    }

    function validarDescripcionPedido() {
        const $descripcion = $('#descripcion');
        if (!$descripcion.length) return true;

        const valor = String($descripcion.val() || '').trim();
        if (!valor) {
            return marcarErrorPedido($descripcion, 'La descripción del pedido es obligatoria.');
        }

        if (valor.length < 3) {
            return marcarErrorPedido($descripcion, `Faltan caracteres: mínimo 3 (actual: ${valor.length}).`);
        }

        if (valor.length > 500) {
            return marcarErrorPedido($descripcion, 'Máximo 500 caracteres permitidos.');
        }

        return marcarValidoPedido($descripcion);
    }

    function validarCantidadPedido() {
        const $cantidad = $('#cantidad');
        if (!$cantidad.length) return true;

        const raw = String($cantidad.val() || '').trim();
        if (!raw || !/^\d+$/.test(raw) || parseInt(raw, 10) <= 0) {
            return marcarErrorPedido($cantidad, 'La cantidad debe ser un número entero mayor que cero.');
        }

        return marcarValidoPedido($cantidad);
    }

    function validarDecimalNoNegativo($input, mensajeObligatorio, mensajeInvalido, esObligatorio = false) {
        if (!$input || !$input.length) return true;
        const raw = String($input.val() || '').trim();

        if (raw === '') {
            if (esObligatorio) {
                return marcarErrorPedido($input, mensajeObligatorio);
            }
            limpiarEstadoPedido($input);
            return true;
        }

        const num = parsearDecimalSeguro(raw);
        if (Number.isNaN(num) || num < 0) {
            return marcarErrorPedido($input, mensajeInvalido);
        }

        return marcarValidoPedido($input);
    }

    function validarMetodoServicio() {
        const $metodo = $('#metodoServicio');
        if (!$metodo.length) return true;
        const valor = String($metodo.val() || '').trim();
        if (!valor) {
            limpiarEstadoPedido($metodo);
            return true;
        }
        if (!/^[a-zA-Z0-9ñÑáéíóúÁÉÍÓÚ\s]+$/.test(valor)) {
            return marcarErrorPedido($metodo, 'El método de servicio solo admite letras, números y espacios.');
        }
        return marcarValidoPedido($metodo);
    }

    function vincularValidacionesTiempoReal() {
        $idCliente.on('change blur', function () {
            if (bloqueandoValidacion) return;
            validarSelectPedido($idCliente, 'Seleccione un cliente.');
        });

        $('#idTipoPedido').on('change blur', function () {
            if (bloqueandoValidacion) return;
            validarSelectPedido($(this), 'Seleccione un tipo de pedido.');
        });

        $('#fechaCreacion').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarFechaCreacion();
            validarFechaEntrega();
        });

        $('#fechaEntrega').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarFechaEntrega();
        });

        $('#descripcion').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarDescripcionPedido();
        });

        $idProducto.on('change blur', function () {
            if (bloqueandoValidacion || silenciarCambioProducto) return;
            validarSelectPedido($idProducto, 'Seleccione un producto.');
        });

        $filtroColor.on('change blur', function () {
            if (bloqueandoValidacion) return;
            validarColoresMultiples();
        });

        $idProductoCaracteristica.on('change blur', function () {
            if (bloqueandoValidacion || silenciarValidacionVariantes) return;
            validarVariantesMultiples();
        });

        $('#idServicio').on('change blur', function () {
            if (bloqueandoValidacion) return;
            validarSelectPedido($(this), 'Seleccione un servicio.');
        });

        $('#cantidad').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarCantidadPedido();
        });

        $('#costoManoObra').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarDecimalNoNegativo(
                $(this),
                'El costo de mano de obra es obligatorio.',
                'Ingrese un monto válido mayor o igual a 0.',
                false
            );
        });

        $('#costoMateriales').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarDecimalNoNegativo(
                $(this),
                'El costo de materiales es obligatorio.',
                'Ingrese un monto válido mayor o igual a 0.',
                false
            );
        });

        $('#descuentoProducto').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarDecimalNoNegativo(
                $(this),
                'El descuento del producto no es válido.',
                'Ingrese un descuento válido mayor o igual a 0.',
                false
            );
        });

        $('#descuentoDivisa').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarDecimalNoNegativo(
                $(this),
                'El descuento general no es válido.',
                'Ingrese un descuento válido mayor o igual a 0.',
                false
            );
        });

        $('#metodoServicio').on('input change blur', function () {
            if (bloqueandoValidacion) return;
            validarMetodoServicio();
        });
    }

    // ==========================================
    // BUSCADOR NATIVO CON SCROLL Y MENSAJE DE "NO ENCONTRADO"
    // ==========================================
    function transformarSelectConBuscadorNativo($selectOriginal, placeholder = 'Escriba para filtrar...') {
        if (!$selectOriginal.length) return;

        const idSelect = $selectOriginal.attr('id') || 'sel_' + Math.random().toString(36).substr(2, 9);
        $(`#wrapper_${idSelect}`).remove();

        $selectOriginal.hide();

        const $wrapper = $(`<div id="wrapper_${idSelect}" class="position-relative mb-2"></div>`);
        const $inputBusqueda = $(`<input type="text" class="form-control form-control-sm mb-1" placeholder="${placeholder}" autocomplete="off">`);
        const $listaSugerencias = $(`<div class="list-group position-absolute w-100 shadow-sm bg-white border" style="max-height: 220px; overflow-y: auto; z-index: 1055; display: none;"></div>`);

        $wrapper.append($inputBusqueda).append($listaSugerencias);
        $selectOriginal.after($wrapper);

        function actualizarSugerencias(filtro = '') {
            $listaSugerencias.empty();
            const terminoNorm = normalizarTexto(filtro);
            const palabrasClave = terminoNorm.split(/\s+/).filter(Boolean);

            let opcionesVisibles = 0;

            $selectOriginal.find('option').each(function () {
                const $opt = $(this);
                const valorOpt = $opt.val();
                const textoOpt = $opt.text();

                if (!valorOpt) return;

                const textoNorm = normalizarTexto(textoOpt);
                const coincide = palabrasClave.length === 0 || palabrasClave.every(palabra => textoNorm.includes(palabra));

                if (coincide) {
                    opcionesVisibles++;
                    const $item = $(`<button type="button" class="list-group-item list-group-item-action py-2 px-2 small">${escaparHtml(textoOpt)}</button>`);

                    if ($opt.is(':selected')) {
                        $item.addClass('active text-white');
                    }

                    $item.on('click', function (e) {
                        e.preventDefault();
                        $selectOriginal.val(valorOpt).trigger('change');
                        $inputBusqueda.val(textoOpt);
                        $listaSugerencias.hide();
                    });

                    $listaSugerencias.append($item);
                }
            });

            if (opcionesVisibles === 0) {
                $listaSugerencias.append(`<div class="list-group-item py-2 px-2 small text-muted text-center fst-italic">No se encontró ningún registro que coincida.</div>`);
            }

            $listaSugerencias.show();
        }

        $inputBusqueda.on('focus click', function () {
            actualizarSugerencias($(this).val());
        });

        $inputBusqueda.on('input', function () {
            actualizarSugerencias($(this).val());
        });

        $inputBusqueda.on('blur', function () {
            setTimeout(() => {
                if (!$selectOriginal.val()) {
                    $inputBusqueda.val('');
                }
                if (!bloqueandoValidacion) {
                    $selectOriginal.trigger('blur');
                }
            }, 150);
        });

        $selectOriginal.on('change', function () {
            const textoSeleccionado = $(this).find('option:selected').text();
            if (!$(this).val()) {
                $inputBusqueda.val('');
            } else {
                $inputBusqueda.val(textoSeleccionado);
            }
        });

        $(document).on('click.cierreBuscador_' + idSelect, function (e) {
            if (!$(e.target).closest($wrapper).length) {
                $listaSugerencias.hide();
            }
        });
    }

    // ==========================================
    // SELECCIÓN MÚLTIPLE DE COLORES Y MODAL DE VARIANTES
    // ==========================================
    function sincronizarCantidadTotalDesdeVariantes() {
        if (!variantesSeleccionadas.length) return;
        const suma = variantesSeleccionadas.reduce((acc, v) => {
            const c = parseInt(v.cantidad, 10);
            return acc + (Number.isFinite(c) && c > 0 ? c : 0);
        }, 0);
        if (suma > 0) {
            $('#cantidad').val(suma);
            actualizarTotal();
            if (!bloqueandoValidacion) {
                validarCantidadPedido();
            }
        }
    }

    function renderizarChipsColoresMultiples() {
        const $cont = $('#chipsColoresSeleccionados');
        if (!$cont.length) return;
        $cont.empty();

        coloresSeleccionados.forEach(color => {
            const $chip = $(`
                <span class="badge bg-info text-dark d-inline-flex align-items-center gap-1 py-1 px-2">
                    <span>${escaparHtml(color)}</span>
                    <button type="button" class="btn-close btn-quitar-color-multiple" style="font-size: 0.6rem;" aria-label="Quitar color" data-color="${escaparHtml(color)}"></button>
                </span>
            `);
            $cont.append($chip);
        });
    }

    function renderizarListaColoresMultiples(filtro = '') {
        const $lista = $('#listaColoresMultiple');
        if (!$lista.length) return;

        const terminoNorm = normalizarTexto(filtro);
        const palabras = terminoNorm.split(/\s+/).filter(Boolean);
        $lista.empty();

        const coincidencias = catalogoColoresProducto.filter(item => {
            const textoNorm = normalizarTexto(item.color || '');
            return palabras.length === 0 || palabras.every(p => textoNorm.includes(p));
        });

        if (!coincidencias.length) {
            $lista.append('<div class="list-group-item py-2 px-2 small text-muted text-center fst-italic">No hay colores que coincidan.</div>');
            $lista.show();
            return;
        }

        coincidencias.forEach(item => {
            const color = String(item.color);
            const activo = coloresSeleccionados.includes(color);

            const $btn = $(`
                <button type="button" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center py-2 px-2 small ${activo ? 'active' : ''}">
                    <span>${escaparHtml(color)}</span>
                    <i class="bi ${activo ? 'bi-check-square-fill' : 'bi-square'}"></i>
                </button>
            `);

            $btn.on('mousedown', async function (e) {
                e.preventDefault();
                const idx = coloresSeleccionados.indexOf(color);
                if (idx >= 0) {
                    coloresSeleccionados.splice(idx, 1);
                } else {
                    coloresSeleccionados.push(color);
                }

                $filtroColor.val(coloresSeleccionados[0] || '');
                if (!bloqueandoValidacion) {
                    validarColoresMultiples();
                }
                renderizarChipsColoresMultiples();
                renderizarListaColoresMultiples($('#buscarColorMultiple').val());
                await cargarTallasMultiples($idProducto.val(), coloresSeleccionados);
            });

            $lista.append($btn);
        });

        $lista.show();
    }

    function actualizarResumenVariantesEnFormulario() {
        const $btn = $('#btnAbrirModalVariantes');
        const $texto = $('#resumenVariantesTexto');
        const $chips = $('#resumenVariantesChips');
        const $ocultos = $('#inputsOcultosVariantes');

        if (!$btn.length) return;

        if (!coloresSeleccionados.length) {
            $btn.prop('disabled', true);
            $texto.text('Seleccione primero un color');
            $chips.empty();
            $ocultos.empty();
            return;
        }

        $btn.prop('disabled', false);

        if (!variantesSeleccionadas.length) {
            $texto.text('Elegir tallas y cantidades...');
            $chips.empty();
            $ocultos.empty();
            return;
        }

        const totalUnidades = variantesSeleccionadas.reduce((acc, v) => acc + (parseInt(v.cantidad, 10) || 0), 0);
        $texto.text(`${variantesSeleccionadas.length} variante(s) · ${totalUnidades} ud(s).`);

        $chips.empty();
        $ocultos.empty();

        variantesSeleccionadas.forEach((v, idx) => {
            const cant = Number(v.cantidad) || 1;
            $chips.append(`
                <span class="badge bg-light text-dark border d-inline-flex align-items-center gap-1 py-1 px-2">
                    <span>${escaparHtml(v.talla)} (${escaparHtml(v.color)} ×${cant})</span>
                    <button type="button" class="btn-close btn-quitar-variante-chip" style="font-size: 0.55rem;" data-id-carac="${escaparHtml(v.id_producto_caracteristica)}" aria-label="Quitar"></button>
                </span>
            `);

            $ocultos.append(`
                <input type="hidden" name="variantes[${idx}][id_producto_caracteristica]" value="${escaparHtml(v.id_producto_caracteristica)}">
                <input type="hidden" name="variantes[${idx}][color]" value="${escaparHtml(v.color)}">
                <input type="hidden" name="variantes[${idx}][talla]" value="${escaparHtml(v.talla)}">
                <input type="hidden" name="variantes[${idx}][cantidad]" value="${cant}">
            `);
        });
    }

    function renderizarVariantesEnModal() {
        const $tbody = $('#cuerpoTablaVariantesModal');
        const $badgeTotal = $('#badgeTotalUnidadesVariantes');
        if (!$tbody.length) return;

        $tbody.empty();

        if (!variantesSeleccionadas.length) {
            $tbody.append(`
                <tr>
                    <td colspan="5" class="text-center text-muted small py-3 fst-italic">
                        Busca y selecciona una o más tallas arriba para asignar cantidades.
                    </td>
                </tr>
            `);
            if ($badgeTotal.length) $badgeTotal.text('0 uds.');
            return;
        }

        let suma = 0;

        variantesSeleccionadas.forEach((v) => {
            const cant = parseInt(v.cantidad, 10) > 0 ? parseInt(v.cantidad, 10) : 1;
            suma += cant;
            const detalle = [v.tipo_de_prenda, v.detalle_material].filter(Boolean).join(' · ') || '-';

            const $tr = $(`
                <tr data-id-carac="${escaparHtml(v.id_producto_caracteristica)}">
                    <td class="small">${escaparHtml(v.color)}</td>
                    <td class="small fw-semibold">${escaparHtml(v.talla)}</td>
                    <td class="small text-muted">${escaparHtml(detalle)}</td>
                    <td>
                        <input type="number" min="1" step="1" class="form-control form-control-sm text-center input-cantidad-variante-modal" value="${cant}">
                    </td>
                    <td class="text-center">
                        <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2 btn-quitar-variante-modal" data-id-carac="${escaparHtml(v.id_producto_caracteristica)}" title="Quitar">
                            <i class="bi bi-x-lg"></i>
                        </button>
                    </td>
                </tr>
            `);
            $tbody.append($tr);
        });

        if ($badgeTotal.length) {
            $badgeTotal.text(`${suma} ud(s).`);
        }
    }

    function renderizarVariantesSeleccionadas() {
        const idsCsv = variantesSeleccionadas.map(v => v.id_producto_caracteristica).join(',');
        $idProductoCaracteristica
            .val(variantesSeleccionadas[0]?.id_producto_caracteristica || '')
            .attr('data-variantes-ids', idsCsv);

        actualizarResumenVariantesEnFormulario();
        renderizarVariantesEnModal();

        if (!bloqueandoValidacion && !silenciarValidacionVariantes) {
            if (variantesSeleccionadas.length > 0 || $('#btnAbrirModalVariantes').hasClass('is-invalid')) {
                validarVariantesMultiples();
            }
        }
    }

    function renderizarListaTallasMultiples(filtro = '') {
        const $lista = $('#listaTallasMultiple');
        if (!$lista.length) return;

        const terminoNorm = normalizarTexto(filtro);
        const palabras = terminoNorm.split(/\s+/).filter(Boolean);
        $lista.empty();

        const coincidencias = catalogoTallasPorColor.filter(t => {
            const etiqueta = `${t.color} ${t.talla} ${t.detalle_material} ${t.tipo_de_prenda}`;
            const textoNorm = normalizarTexto(etiqueta);
            return palabras.length === 0 || palabras.every(p => textoNorm.includes(p));
        });

        if (!coincidencias.length) {
            $lista.append('<div class="list-group-item py-2 px-2 small text-muted text-center fst-italic">No hay tallas disponibles para los colores elegidos.</div>');
            $lista.show();
            return;
        }

        coincidencias.forEach(t => {
            const idCarac = String(t.id_producto_caracteristica);
            const seleccionada = variantesSeleccionadas.some(v => String(v.id_producto_caracteristica) === idCarac);
            const etiqueta = `Talla ${t.talla} · ${t.color}${t.tipo_de_prenda ? ` (${t.tipo_de_prenda})` : ''}`;

            const $btn = $(`
                <button type="button" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center py-2 px-2 small ${seleccionada ? 'active' : ''}">
                    <span class="text-truncate me-2">${escaparHtml(etiqueta)}</span>
                    <i class="bi ${seleccionada ? 'bi-check-circle-fill' : 'bi-plus-circle'}"></i>
                </button>
            `);

            $btn.on('mousedown', function (e) {
                e.preventDefault();
                const idx = variantesSeleccionadas.findIndex(v => String(v.id_producto_caracteristica) === idCarac);
                if (idx >= 0) {
                    variantesSeleccionadas.splice(idx, 1);
                } else {
                    variantesSeleccionadas.push({
                        id_producto_caracteristica: idCarac,
                        color: t.color,
                        talla: t.talla,
                        detalle_material: t.detalle_material,
                        tipo_de_prenda: t.tipo_de_prenda,
                        cantidad: 1
                    });
                }

                renderizarVariantesSeleccionadas();
                sincronizarCantidadTotalDesdeVariantes();
                renderizarListaTallasMultiples($('#buscarTallaMultiple').val());
            });

            $lista.append($btn);
        });

        $lista.show();
    }

    function inicializarSelectorColoresYTallasMultiples() {
        asegurarControlesMultiplesColorYTalla();

        const $buscarColor = $('#buscarColorMultiple');
        const $listaColor = $('#listaColoresMultiple');
        const $contColor = $('#selectorColoresPedido');

        const $btnAbrirModal = $('#btnAbrirModalVariantes');
        const $gatillo = $('#gatilloModalVariantes');
        const $buscarTalla = $('#buscarTallaMultiple');
        const $listaTalla = $('#listaTallasMultiple');
        const $modalVarEl = $('#modalVariantesPedido');

        if ($buscarColor.length && $listaColor.length && $contColor.length) {
            $buscarColor.off('.colorMulti');
            $listaColor.off('.colorMulti');
            $contColor.off('.colorMulti');
            $(document).off('click.colorMulti');

            $buscarColor.on('focus.colorMulti click.colorMulti', function () {
                if ($(this).prop('disabled')) return;
                renderizarListaColoresMultiples($(this).val());
            });

            $buscarColor.on('input.colorMulti', function () {
                if ($(this).prop('disabled')) return;
                renderizarListaColoresMultiples($(this).val());
            });

            $contColor.on('mousedown.colorMulti', '.btn-quitar-color-multiple', async function (e) {
                e.preventDefault();
                const colorQuitar = String($(this).data('color'));
                coloresSeleccionados = coloresSeleccionados.filter(c => c !== colorQuitar);
                $filtroColor.val(coloresSeleccionados[0] || '');
                if (!bloqueandoValidacion) {
                    validarColoresMultiples();
                }
                renderizarChipsColoresMultiples();
                if ($listaColor.is(':visible')) {
                    renderizarListaColoresMultiples($buscarColor.val());
                }
                await cargarTallasMultiples($idProducto.val(), coloresSeleccionados);
            });

            $(document).on('click.colorMulti', function (e) {
                if (!$(e.target).closest($contColor).length) {
                    $listaColor.hide();
                }
            });
        }

        if ($btnAbrirModal.length) {
            $btnAbrirModal.off('.modalVarBtn').on('click.modalVarBtn', function () {
                if ($(this).prop('disabled')) return;
                renderizarVariantesEnModal();
                if (modalVariantes) {
                    modalVariantes.show();
                }
            });
        }

        if ($gatillo.length) {
            $gatillo.off('.chipVar').on('click.chipVar', '.btn-quitar-variante-chip', function (e) {
                e.preventDefault();
                e.stopPropagation();
                const idQuitar = String($(this).data('id-carac'));
                variantesSeleccionadas = variantesSeleccionadas.filter(v => String(v.id_producto_caracteristica) !== idQuitar);
                renderizarVariantesSeleccionadas();
                sincronizarCantidadTotalDesdeVariantes();
                if (!bloqueandoValidacion) {
                    validarVariantesMultiples();
                }
            });
        }

        if ($buscarTalla.length && $listaTalla.length) {
            $buscarTalla.off('.tallaMulti');
            $listaTalla.off('.tallaMulti');

            $buscarTalla.on('focus.tallaMulti click.tallaMulti', function () {
                if ($(this).prop('disabled')) return;
                renderizarListaTallasMultiples($(this).val());
            });

            $buscarTalla.on('input.tallaMulti', function () {
                if ($(this).prop('disabled')) return;
                renderizarListaTallasMultiples($(this).val());
            });

            $(document).off('click.tallaMulti').on('click.tallaMulti', function (e) {
                if (!$(e.target).closest('#buscarTallaMultiple, #listaTallasMultiple').length) {
                    $listaTalla.hide();
                }
            });
        }

        if ($modalVarEl.length) {
            $modalVarEl.off('.modalVarEvents');

            $modalVarEl.on('click.modalVarEvents', '.btn-quitar-variante-modal', function (e) {
                e.preventDefault();
                const idQuitar = String($(this).data('id-carac'));
                variantesSeleccionadas = variantesSeleccionadas.filter(v => String(v.id_producto_caracteristica) !== idQuitar);
                renderizarVariantesSeleccionadas();
                sincronizarCantidadTotalDesdeVariantes();
                if (!bloqueandoValidacion) {
                    validarVariantesMultiples();
                }
                if ($listaTalla.is(':visible')) {
                    renderizarListaTallasMultiples($buscarTalla.val());
                }
            });

            $modalVarEl.on('input.modalVarEvents change.modalVarEvents', '.input-cantidad-variante-modal', function () {
                const $tr = $(this).closest('tr');
                const idCarac = String($tr.data('id-carac'));
                const nuevaCant = parseInt($(this).val(), 10);
                const item = variantesSeleccionadas.find(v => String(v.id_producto_caracteristica) === idCarac);
                if (item) {
                    item.cantidad = Number.isFinite(nuevaCant) && nuevaCant > 0 ? nuevaCant : 1;
                }
                sincronizarCantidadTotalDesdeVariantes();
                actualizarResumenVariantesEnFormulario();
                if (!bloqueandoValidacion) {
                    validarVariantesMultiples();
                }
            });

            $modalVarEl.on('click.modalVarEvents', '#btnConfirmarVariantesModal', function () {
                renderizarVariantesSeleccionadas();
                sincronizarCantidadTotalDesdeVariantes();
                if (!bloqueandoValidacion) {
                    validarVariantesMultiples();
                }
                if (modalVariantes) {
                    modalVariantes.hide();
                }
            });
        }
    }

    // ==========================================
    // BUSCADOR MÚLTIPLE DE MATERIAS PRIMAS ACTIVAS
    // ==========================================
    function renderizarChipsMateriales() {
        const $contenedor = $('#chipsMaterialesSeleccionados');
        if (!$contenedor.length) return;

        $contenedor.empty();

        materialesSeleccionados.forEach((mat) => {
            const $chip = $(`
                <span class="badge bg-primary d-inline-flex align-items-center gap-1 py-1 px-2" data-id="${mat.id}">
                    <span>${escaparHtml(mat.nombre)} (+${formatearDecimal(mat.costo)})</span>
                    <button type="button" class="btn-close btn-close-white btn-quitar-material" style="font-size: 0.65rem;" aria-label="Quitar" data-id="${mat.id}"></button>
                </span>
            `);
            $contenedor.append($chip);
        });
    }

    function recalcularSumaMaterialesEnCampo() {
        const $campo = $('#costoMateriales');
        if (!$campo.length) return;

        const suma = materialesSeleccionados.reduce((acc, item) => {
            const costo = Number(item.costo) || 0;
            return acc + costo;
        }, 0);

        $campo.val(suma.toFixed(2)).trigger('input');
    }

    function renderizarListaMateriasPrimas(filtro = '') {
        const $lista = $('#listaMateriasPrimas');
        if (!$lista.length) return;

        const terminoNorm = normalizarTexto(filtro);
        const palabras = terminoNorm.split(/\s+/).filter(Boolean);

        $lista.empty();

        const coincidencias = catalogoMateriasPrimas.filter((mp) => {
            const etiqueta = `${mp.nombre_materia_prima || ''} ${mp.unidad_de_medida || ''} ${mp.costo_unitario || ''}`;
            const textoNorm = normalizarTexto(etiqueta);
            return palabras.length === 0 || palabras.every((p) => textoNorm.includes(p));
        });

        if (coincidencias.length === 0) {
            $lista.append(
                '<div class="list-group-item py-2 px-2 small text-muted text-center fst-italic">No hay materias primas activas que coincidan.</div>'
            );
            $lista.show();
            return;
        }

        coincidencias.forEach((mp) => {
            const id = String(mp.id_materia_prima);
            const nombre = String(mp.nombre_materia_prima || 'Sin nombre');
            const costo = Number(mp.costo_unitario) || 0;
            const yaSeleccionado = materialesSeleccionados.some((item) => String(item.id) === id);

            const $item = $(`
                <button type="button" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center py-2 px-2 small ${yaSeleccionado ? 'active' : ''}">
                    <span class="text-truncate me-2">${escaparHtml(nombre)}</span>
                    <span class="fw-semibold text-nowrap">$ ${formatearDecimal(costo)}</span>
                </button>
            `);

            $item.on('mousedown', function (e) {
                e.preventDefault();

                const indiceExistente = materialesSeleccionados.findIndex((item) => String(item.id) === id);
                if (indiceExistente >= 0) {
                    materialesSeleccionados.splice(indiceExistente, 1);
                } else {
                    materialesSeleccionados.push({ id, nombre, costo });
                }

                renderizarChipsMateriales();
                recalcularSumaMaterialesEnCampo();
                renderizarListaMateriasPrimas($('#buscarMateriaPrima').val());
            });

            $lista.append($item);
        });

        $lista.show();
    }

    function inicializarBuscadorMateriales() {
        const $buscar = $('#buscarMateriaPrima');
        const $lista = $('#listaMateriasPrimas');
        const $contenedor = $('#selectorMaterialesPedido');
        const $campoCosto = $('#costoMateriales');

        if (!$buscar.length || !$lista.length || !$contenedor.length) return;

        $buscar.off('.materialesPedido');
        $(document).off('click.materialesPedido');
        $contenedor.off('mousedown.materialesPedido click.materialesPedido', '.btn-quitar-material');
        $campoCosto.off('input.materialesPedido');

        $buscar.on('focus.materialesPedido click.materialesPedido', function () {
            renderizarListaMateriasPrimas($(this).val());
        });

        $buscar.on('input.materialesPedido', function () {
            renderizarListaMateriasPrimas($(this).val());
        });

        $contenedor.on('mousedown.materialesPedido', '.btn-quitar-material', function (e) {
            e.preventDefault();
            const idQuitar = String($(this).data('id'));
            materialesSeleccionados = materialesSeleccionados.filter((item) => String(item.id) !== idQuitar);
            renderizarChipsMateriales();
            recalcularSumaMaterialesEnCampo();
            if ($lista.is(':visible')) {
                renderizarListaMateriasPrimas($buscar.val());
            }
        });

        $campoCosto.on('input.materialesPedido', function () {
            actualizarTotal();
        });

        $(document).on('click.materialesPedido', function (e) {
            if (!$(e.target).closest($contenedor).length) {
                $lista.hide();
            }
        });
    }

    function limpiarSeleccionMateriales() {
        materialesSeleccionados = [];
        $('#buscarMateriaPrima').val('');
        $('#listaMateriasPrimas').hide().empty();
        renderizarChipsMateriales();
    }

    function actualizarTotal() {
        const cantidad = Number($('#cantidad').val()) || 0;
        const manoObra = Number(($('#costoManoObra').val() || '').replace(',', '.')) || 0;
        const materiales = Number(($('#costoMateriales').val() || '').replace(',', '.')) || 0;
        const descuentoProductoUnitario = Number(($('#descuentoProducto').val() || '').replace(',', '.')) || 0;
        const descuentoGeneral = Number(($('#descuentoDivisa').val() || '').replace(',', '.')) || 0;

        const costoUnitarioNeto = (manoObra + materiales) - descuentoProductoUnitario;
        let total = (costoUnitarioNeto * cantidad) - descuentoGeneral;

        if (total < 0) total = 0;

        $('#totalVisual').text(total.toFixed(2));
    }

    function resetColores() {
        asegurarControlesMultiplesColorYTalla();
        catalogoColoresProducto = [];
        coloresSeleccionados = [];
        $filtroColor.html('<option value="">Seleccione primero un producto</option>').prop('disabled', true).hide();
        $('#buscarColorMultiple').prop('disabled', true).val('').attr('placeholder', 'Seleccione primero un producto');
        $('#listaColoresMultiple').hide().empty();
        $('#chipsColoresSeleccionados').empty();
        limpiarEstadoPedido($filtroColor);
    }

    function resetTallas() {
        asegurarControlesMultiplesColorYTalla();
        catalogoTallasPorColor = [];
        variantesSeleccionadas = [];
        $idProductoCaracteristica.html('<option value="">Seleccione primero un color</option>').prop('disabled', true).hide();
        $('#btnAbrirModalVariantes').prop('disabled', true);
        $('#resumenVariantesTexto').text('Seleccione primero un color');
        $('#resumenVariantesChips').empty();
        $('#inputsOcultosVariantes').empty();
        $('#buscarTallaMultiple').prop('disabled', true).val('').attr('placeholder', 'Seleccione primero un color');
        $('#listaTallasMultiple').hide().empty();
        $('#cuerpoTablaVariantesModal').empty();
        $('#badgeTotalUnidadesVariantes').text('0 uds.');
        limpiarEstadoPedido($idProductoCaracteristica);
    }

    // ==========================================
    // AJAX: CARGAR CATÁLOGOS INICIALES
    // ==========================================
    async function cargarCatalogos() {
        try {
            const respuesta = await $.ajax({
                url: `${BASE_URL}&accion=obtener_catalogos`,
                type: 'GET',
                dataType: 'json'
            });

            if (!respuesta.success) {
                throw new Error(respuesta.message || 'Error al cargar los catálogos.');
            }

            const { clientes, tiposPedido, productos, servicios, materiasPrimas = [] } = respuesta.data;

            if ($idCliente.length) {
                $idCliente.html('<option value="">Seleccione un cliente</option>');
                clientes.forEach(c => {
                    const tipoDoc = (c.tipo_de_documento ?? c.tipo_documento ?? '').toString().trim();
                    const numDoc = (c.numero_de_documento ?? c.cedula ?? c.documento ?? 's/d').toString().trim();
                    const docEtiqueta = [tipoDoc, numDoc].filter(Boolean).join('-');
                    $idCliente.append(new Option(`${c.nombre_razon_social || ''} ${c.apellido || ''} - ${docEtiqueta}`, c.id_cliente));
                });
                transformarSelectConBuscadorNativo($idCliente, 'Buscar cliente por nombre o documento...');
            }

            const $selTipoPedido = $('#idTipoPedido');
            if ($selTipoPedido.length) {
                $selTipoPedido.html('<option value="">Seleccione un tipo</option>');
                tiposPedido.forEach(tp => {
                    $selTipoPedido.append(new Option(tp.nombre_tipo_pedido, tp.id_tipo_pedido));
                });
            }

            if ($idProducto.length) {
                $idProducto.html('<option value="">Seleccione un producto</option>');
                productos.forEach(p => {
                    $idProducto.append(new Option(`${p.nombre_producto} - ${p.tipo_de_producto || 'Sin tipo'}`, p.id_producto));
                });
                transformarSelectConBuscadorNativo($idProducto, 'Buscar producto por nombre...');
            }

            const $selServicio = $('#idServicio');
            if ($selServicio.length) {
                $selServicio.html('<option value="">Seleccione un servicio</option>');
                servicios.forEach(s => {
                    $selServicio.append(new Option(s.nombre_servicio, s.id_servicio));
                });
            }

            catalogoMateriasPrimas = Array.isArray(materiasPrimas) ? materiasPrimas : [];
            inicializarBuscadorMateriales();
            inicializarSelectorColoresYTallasMultiples();

            const $containerTiposReporte = $('#reporteTiposPedidoContainer');
            if ($containerTiposReporte.length) {
                let htmlTipos = '';
                tiposPedido.forEach(tp => {
                    htmlTipos += `
                        <div class="form-check">
                            <input class="form-check-input chk-filtro" type="checkbox" name="id_tipo_pedido[]" value="${tp.id_tipo_pedido}" id="tp_${tp.id_tipo_pedido}">
                            <label class="form-check-label small" for="tp_${tp.id_tipo_pedido}">${escaparHtml(tp.nombre_tipo_pedido)}</label>
                        </div>`;
                });
                $containerTiposReporte.html(htmlTipos);
            }

            const $containerServiciosReporte = $('#reporteServiciosContainer');
            if ($containerServiciosReporte.length) {
                let htmlServicios = '';
                servicios.forEach(serv => {
                    htmlServicios += `
                        <div class="form-check">
                            <input class="form-check-input chk-filtro" type="checkbox" name="id_servicio[]" value="${serv.id_servicio}" id="serv_${serv.id_servicio}">
                            <label class="form-check-label small" for="serv_${serv.id_servicio}">${escaparHtml(serv.nombre_servicio)}</label>
                        </div>`;
                });
                $containerServiciosReporte.html(htmlServicios);
            }

        } catch (error) {
            console.error(error);
            await errorAlert('Error', 'No se pudieron cargar los datos iniciales del sistema.');
        }
    }

    // ==========================================
    // RESTRICCIONES DE ENTRADA
    // ==========================================
    function numerosDecimalesTeclado(e) {
        if (['Backspace', 'Tab', 'ArrowLeft', 'ArrowRight', 'Delete', 'Enter'].includes(e.key)) return;
        if (!/^[0-9.,]$/.test(e.key)) e.preventDefault();
    }

    function alfanumericosTeclado(e) {
        if (['Backspace', 'Tab', 'ArrowLeft', 'ArrowRight', 'Delete', 'Enter'].includes(e.key)) return;
        if (!/^[a-zA-Z0-9ñÑáéíóúÁÉÍÓÚ\s]$/.test(e.key)) e.preventDefault();
    }

    const $cantidad = $('#cantidad');
    if ($cantidad.length) {
        $cantidad.on('keydown', soloNumerosTeclado);
        $cantidad.on('input', actualizarTotal);
    }

    const $metodoServicio = $('#metodoServicio');
    if ($metodoServicio.length) {
        $metodoServicio.on('keydown', alfanumericosTeclado);
    }

    const idsDecimales = ['costoManoObra', 'costoMateriales', 'descuentoProducto', 'descuentoDivisa'];
    idsDecimales.forEach(id => {
        const $campo = $(`#${id}`);
        if ($campo.length) {
            $campo.on('keydown', numerosDecimalesTeclado);
            $campo.on('input', actualizarTotal);
        }
    });

    const $reporteCantidad = $('#reporteCantidad');
    const $reporteMonto = $('#reporteMonto');
    if ($reporteCantidad.length) $reporteCantidad.on('keydown', soloNumerosTeclado);
    if ($reporteMonto.length) $reporteMonto.on('keydown', numerosDecimalesTeclado);

    // ==========================================
    // AJAX: CARGAR COLORES Y TALLAS (MÚLTIPLES)
    // ==========================================
    async function cargarColores(productoId, coloresPreseleccionados = [], variantesPreseleccionadas = []) {
        resetColores();
        resetTallas();

        if (!productoId) return;

        $filtroColor.html('<option value="">Cargando colores...</option>').hide();
        $('#buscarColorMultiple').prop('disabled', true).attr('placeholder', 'Cargando colores...');

        try {
            const respuesta = await $.ajax({
                url: `${BASE_URL}&accion=colores_por_producto`,
                type: 'GET',
                data: { id_producto: productoId },
                dataType: 'json'
            });

            if (!respuesta.success) throw new Error(respuesta.message || 'No se pudieron cargar los colores.');

            catalogoColoresProducto = Array.isArray(respuesta.data) ? respuesta.data : [];

            if (!catalogoColoresProducto.length) {
                $filtroColor.html('<option value="">No hay colores activos</option>').prop('disabled', true).hide();
                $('#buscarColorMultiple').prop('disabled', true).attr('placeholder', 'No hay colores activos');
                return;
            }

            $filtroColor.html('<option value="">Seleccione colores</option>');
            catalogoColoresProducto.forEach(item => {
                $filtroColor.append($('<option>').val(item.color).text(item.color));
            });

            const listaInicialColores = Array.isArray(coloresPreseleccionados)
                ? coloresPreseleccionados.filter(Boolean).map(String)
                : (coloresPreseleccionados ? [String(coloresPreseleccionados)] : []);

            coloresSeleccionados = listaInicialColores.filter(c =>
                catalogoColoresProducto.some(item => String(item.color) === c)
            );

            $filtroColor.val(coloresSeleccionados[0] || '').prop('disabled', false).hide();
            $('#buscarColorMultiple').prop('disabled', false).attr('placeholder', 'Buscar y agregar color...');

            renderizarChipsColoresMultiples();
            if (!bloqueandoValidacion && coloresSeleccionados.length) {
                validarColoresMultiples();
            }

            if (coloresSeleccionados.length) {
                await cargarTallasMultiples(productoId, coloresSeleccionados, variantesPreseleccionadas);
            }
        } catch (error) {
            console.error(error);
            $filtroColor.html('<option value="">Error al cargar colores</option>').prop('disabled', true).hide();
            $('#buscarColorMultiple').prop('disabled', true).attr('placeholder', 'Error al cargar colores');
            await errorAlert('Error', error.message || 'Error de comunicación con el servidor.');
        }
    }

    async function cargarTallasMultiples(productoId, listaColores = [], variantesPreseleccionadas = []) {
        catalogoTallasPorColor = [];
        $('#listaTallasMultiple').hide().empty();
        silenciarValidacionVariantes = true;

        if (!productoId || !Array.isArray(listaColores) || !listaColores.length) {
            variantesSeleccionadas = [];
            renderizarVariantesSeleccionadas();
            $('#btnAbrirModalVariantes').prop('disabled', true);
            $('#resumenVariantesTexto').text('Seleccione primero un color');
            $('#buscarTallaMultiple').prop('disabled', true).val('').attr('placeholder', 'Seleccione primero un color');
            $idProductoCaracteristica.html('<option value="">Seleccione primero un color</option>').prop('disabled', true).hide();
            limpiarEstadoPedido($idProductoCaracteristica);
            silenciarValidacionVariantes = false;
            return;
        }

        $('#btnAbrirModalVariantes').prop('disabled', false);
        $('#resumenVariantesTexto').text('Elegir tallas y cantidades...');
        $('#buscarTallaMultiple').prop('disabled', false).attr('placeholder', 'Buscar por talla, color, prenda o material...');
        $idProductoCaracteristica.prop('disabled', false).hide();

        try {
            const respuestas = await Promise.all(
                listaColores.map(color =>
                    $.ajax({
                        url: `${BASE_URL}&accion=tallas_por_producto_y_color`,
                        type: 'GET',
                        data: { id_producto: productoId, color: color },
                        dataType: 'json'
                    })
                )
            );

            const mapaUnico = new Map();

            respuestas.forEach((resp, idx) => {
                const colorConsultado = listaColores[idx];
                if (resp && resp.success && Array.isArray(resp.data)) {
                    resp.data.forEach(item => {
                        const idCarac = String(item.id_producto_caracteristica);
                        if (!mapaUnico.has(idCarac)) {
                            mapaUnico.set(idCarac, {
                                id_producto_caracteristica: idCarac,
                                color: item.color || colorConsultado,
                                talla: item.talla || 'N/A',
                                detalle_material: item.detalle_material || '',
                                tipo_de_prenda: item.tipo_de_prenda || ''
                            });
                        }
                    });
                }
            });

            catalogoTallasPorColor = Array.from(mapaUnico.values());

            $idProductoCaracteristica.html('<option value="">Seleccione tallas</option>').hide();
            catalogoTallasPorColor.forEach(item => {
                const textoOpt = `${item.color} | Talla: ${item.talla} | Material: ${item.detalle_material || 'N/A'} | Prenda: ${item.tipo_de_prenda || 'N/A'}`;
                $idProductoCaracteristica.append($('<option>').val(item.id_producto_caracteristica).text(textoOpt));
            });

            variantesSeleccionadas = variantesSeleccionadas.filter(v =>
                listaColores.includes(String(v.color))
            );

            if (Array.isArray(variantesPreseleccionadas) && variantesPreseleccionadas.length) {
                variantesPreseleccionadas.forEach(pre => {
                    const idPre = String(pre.id_producto_caracteristica);
                    const encontrada = catalogoTallasPorColor.find(t => t.id_producto_caracteristica === idPre);
                    if (encontrada && !variantesSeleccionadas.some(v => v.id_producto_caracteristica === idPre)) {
                        variantesSeleccionadas.push({
                            ...encontrada,
                            cantidad: parseInt(pre.cantidad, 10) > 0 ? parseInt(pre.cantidad, 10) : 1
                        });
                    }
                });
            }

            renderizarVariantesSeleccionadas();
            sincronizarCantidadTotalDesdeVariantes();
        } catch (error) {
            console.error(error);
            await errorAlert('Error', 'No se pudieron cargar las tallas para los colores seleccionados.');
        } finally {
            silenciarValidacionVariantes = false;
        }
    }

    function badgeEstado(estado) {
        const valor = String(estado || '').toLowerCase();
        let clase = 'bg-secondary';
        if (valor === 'pendiente') clase = 'bg-warning text-dark';
        if (valor === 'en proceso') clase = 'bg-info text-dark';
        if (valor === 'realizado') clase = 'bg-primary';
        if (valor === 'entregado') clase = 'bg-success';
        if (valor === 'inhabilitado') clase = 'bg-danger';

        return `<span class="badge ${clase}">${escaparHtml(estado)}</span>`;
    }

    function formatearFechaTabla(fecha) {
        if (!fecha) return '';
        const partes = String(fecha).split(' ')[0].split('-');
        return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : String(fecha);
    }

    function textoBusquedaPedido(row) {
        if (!row || typeof row !== 'object') return '';

        const cliente = row.cliente || {};
        const detalle = row.detalle || {};

        const campos = [
            row.id_pedido,
            `#${row.id_pedido}`,
            row.fecha_creacion,
            formatearFechaTabla(row.fecha_creacion),
            row.fecha_entrega,
            formatearFechaTabla(row.fecha_entrega),
            row.nombre_tipo_pedido,
            row.estado_pedido,
            row.descripcion,
            row.descuento_divisa,
            row.monto_total,
            Number(row.monto_total || 0).toFixed(2),

            row.nombre_razon_social,
            row.apellido,
            row.tipo_de_documento,
            row.tipo_documento,
            row.numero_de_documento,
            row.cedula,
            row.documento,
            row.correo,
            row.telefono,
            row.direccion,
            cliente.nombre_razon_social,
            cliente.apellido,
            cliente.tipo_de_documento,
            cliente.tipo_documento,
            cliente.numero_de_documento,
            cliente.cedula,
            cliente.documento,
            cliente.correo,
            cliente.telefono,
            cliente.direccion,

            row.nombre_producto,
            row.tipo_de_producto,
            row.talla,
            row.detalle_material,
            row.color,
            row.tipo_de_prenda,
            row.nombre_servicio,
            row.cantidad,
            row.metodo_servicio,
            detalle.nombre_producto,
            detalle.tipo_de_producto,
            detalle.talla,
            detalle.detalle_material,
            detalle.color,
            detalle.tipo_de_prenda,
            detalle.nombre_servicio,
            detalle.cantidad,
            detalle.metodo_servicio
        ];

        return normalizarTexto(
            campos
                .filter(val => val !== null && val !== undefined && String(val).trim() !== '')
                .join(' ')
        );
    }

    function columnasDataTable() {
        return [
            {
                data: 'id_pedido',
                orderable: false,
                searchable: true,
                render: function (data, type, row) {
                    if (type === 'filter') return textoBusquedaPedido(row);
                    return `<strong>#${data}</strong>`;
                }
            },
            {
                data: 'fecha_creacion',
                type: 'string',
                render: function (data, type, row) {
                    if (!data) return type === 'filter' ? '' : '-';
                    if (type === 'sort' || type === 'type') return data;
                    const formateada = formatearFechaTabla(data);
                    if (type === 'filter') {
                        return normalizarTexto(`${data} ${formateada} ${row.fecha_entrega || ''} ${formatearFechaTabla(row.fecha_entrega)}`);
                    }
                    return formateada;
                }
            },
            {
                data: null,
                type: 'string',
                render: function (data, type) {
                    const cliente = data.cliente || {};
                    const nombre = data.nombre_razon_social ?? cliente.nombre_razon_social ?? '';
                    const apellido = data.apellido ?? cliente.apellido ?? '';
                    const nombreCompleto = `${nombre} ${apellido}`.trim() || 'Sin cliente';

                    const tipoDoc = (
                        data.tipo_de_documento ??
                        data.tipo_documento ??
                        cliente.tipo_de_documento ??
                        cliente.tipo_documento ??
                        ''
                    ).toString().trim();

                    const numDoc = (
                        data.numero_de_documento ??
                        data.cedula ??
                        data.documento ??
                        cliente.numero_de_documento ??
                        cliente.cedula ??
                        cliente.documento ??
                        ''
                    ).toString().trim();

                    const textoDocumento = [tipoDoc, numDoc].filter(Boolean).join(' - ') || 'Sin documento';

                    if (type === 'filter') {
                        return normalizarTexto([
                            nombreCompleto,
                            tipoDoc,
                            numDoc,
                            data.correo,
                            data.telefono,
                            data.direccion,
                            cliente.correo,
                            cliente.telefono,
                            cliente.direccion
                        ].filter(Boolean).join(' '));
                    }

                    return `
                        <strong>${escaparHtml(nombreCompleto)}</strong>
                        <small class="d-block text-muted">
                            ${escaparHtml(textoDocumento)}
                        </small>`;
                }
            },
            {
                data: null,
                type: 'string',
                render: function (data, type) {
                    const detalle = data.detalle || {};
                    const nombreProducto = data.nombre_producto ?? detalle.nombre_producto ?? 'Sin producto';
                    const tipoProducto = data.tipo_de_producto ?? detalle.tipo_de_producto ?? '';
                    const color = data.color ?? detalle.color ?? 'Sin color';
                    const talla = data.talla ?? detalle.talla ?? 'N/A';
                    const material = data.detalle_material ?? detalle.detalle_material ?? '';
                    const prenda = data.tipo_de_prenda ?? detalle.tipo_de_prenda ?? '';

                    if (type === 'filter') {
                        return normalizarTexto([
                            nombreProducto,
                            tipoProducto,
                            color,
                            talla,
                            material,
                            prenda
                        ].filter(Boolean).join(' '));
                    }

                    return `
                        <strong>${escaparHtml(nombreProducto)}</strong>
                        <small class="d-block text-muted">
                            ${escaparHtml(color)} · Talla: ${escaparHtml(talla)}
                        </small>`;
                }
            },
            {
                data: 'nombre_servicio',
                type: 'string',
                render: function (data, type, row) {
                    const detalle = row.detalle || {};
                    const servicio = data ?? detalle.nombre_servicio ?? '';
                    const metodo = row.metodo_servicio ?? detalle.metodo_servicio ?? '';

                    if (type === 'filter') {
                        return normalizarTexto(`${servicio} ${metodo}`);
                    }
                    return escaparHtml(servicio || 'Sin servicio');
                }
            },
            { data: 'cantidad', type: 'num' },
            {
                data: 'estado_pedido',
                type: 'string',
                render: function (data, type, row) {
                    if (type === 'filter') {
                        return normalizarTexto(`${data || ''} ${row.nombre_tipo_pedido || ''} ${row.descripcion || ''}`);
                    }
                    return badgeEstado(data);
                }
            },
            {
                data: 'monto_total',
                type: 'num',
                render: data => Number(data || 0).toFixed(2)
            },
            {
                data: null,
                orderable: false,
                searchable: false,
                className: 'text-center',
                render: function (data) {
                    const estado = String(data.estado_pedido || '').toLowerCase();
                    let html = `
                        <button type="button" class="btn btn-sm btn-outline-info btnDetallePedido me-1" data-id="${data.id_pedido}" title="Ver detalle">
                            <i class="bi bi-eye-fill"></i>
                        </button>`;

                    if (estado === 'inhabilitado') {
                        html += `
                            <button type="button" class="btn btn-sm btn-outline-warning btnEditarPedido" data-id="${data.id_pedido}" title="Editar o reactivar">
                                <i class="bi bi-pencil-square"></i>
                            </button>`;
                    } else {
                        html += `
                            <button type="button" class="btn btn-sm btn-outline-primary btnEditarPedido me-1" data-id="${data.id_pedido}" title="Editar pedido">
                                <i class="bi bi-pencil-square"></i>
                            </button>
                            <button type="button" class="btn btn-sm btn-outline-danger btnInhabilitarPedido" data-id="${data.id_pedido}" title="Inhabilitar pedido">
                                <i class="bi bi-trash3-fill"></i>
                            </button>`;
                    }
                    return html;
                }
            }
        ];
    }

    function crearDataTable() {
        if ($.fn.DataTable.isDataTable('#tablaPedidos')) {
            $('#tablaPedidos').DataTable().destroy();
        }

        tablaPedidos = $('#tablaPedidos').DataTable({
            dom: '<"row mb-3"<"col-md-6"l><"col-md-6 text-end"f>>rt<"row mt-3"<"col-md-6"i><"col-md-6"p>>',
            ajax: {
                url: `${BASE_URL}&accion=listar&filtro=${obtenerFiltro()}`,
                type: 'GET',
                dataType: 'json',
                dataSrc: function (json) {
                    if (!json.success) {
                        errorAlert('Error', json.message || 'No se pudieron cargar los registros.');
                        return [];
                    }
                    return json.data || [];
                },
                error: function (xhr) {
                    console.error(xhr.responseText);
                    errorAlert('Error de carga', 'No se pudo conectar con el controlador de pedidos.');
                }
            },
            processing: true,
            responsive: true,
            pageLength: 10,
            order: [[1, 'desc']],
            language: {
                ...lenguajeDataTableEs,
                processing: crearMarkupSkeletonDataTable($('#tablaPedidos thead th').length)
            },
            columns: columnasDataTable()
        });
    }

    function actualizarVista() {
        const $titulo = $('#tituloVista');
        const $icono = $('#iconoEstado');
        const $texto = $('#txtBotonEstado');

        if (verInhabilitados) {
            if ($titulo.length) $titulo.text('Pedidos Inhabilitados');
            if ($texto.length) $texto.text('Ver activos');
            if ($icono.length) $icono.removeClass('bi-eye-slash-fill').addClass('bi-eye-fill');
        } else {
            if ($titulo.length) $titulo.text('Gestión de Pedidos');
            if ($texto.length) $texto.text('Ver inhabilitados');
            if ($icono.length) $icono.removeClass('bi-eye-fill').addClass('bi-eye-slash-fill');
        }
    }

    function limpiarFormulario() {
        bloqueandoValidacion = true;
        silenciarCambioProducto = true;

        $form[0].reset();
        $form.removeClass('was-validated');
        $form.find('input, select, textarea').each(function () {
            limpiarEstadoPedido($(this));
        });

        limpiarSeleccionMateriales();

        $('#accionPedido').val('guardar');
        $('#idPedido').val('');
        $('#fechaCreacion').val(new Date().toISOString().split('T')[0]);

        if ($idCliente.length) {
            $idCliente.val('').trigger('change');
        }

        $idProducto.val('').trigger('change');

        resetColores();
        resetTallas();

        $estadoPedido.html(`
            <option value="pendiente">Pendiente</option>
            <option value="en proceso">En proceso</option>
            <option value="realizado">Realizado</option>
            <option value="entregado">Entregado</option>
        `).val('pendiente').prop('disabled', true);

        $('#tituloModalPedido').html('<i class="bi bi-cart-plus-fill me-2"></i>Registrar Pedido');
        $('#btnGuardarPedido').html('<i class="bi bi-check-circle-fill"></i> Guardar pedido');

        actualizarTotal();
        silenciarCambioProducto = false;
        bloqueandoValidacion = false;
    }

    async function validarFormulario() {
        const vCliente = validarSelectPedido($idCliente, 'Seleccione un cliente.');
        const vTipo = validarSelectPedido($('#idTipoPedido'), 'Seleccione un tipo de pedido.');
        const vFechaCreacion = validarFechaCreacion();
        const vFechaEntrega = validarFechaEntrega();
        const vDescripcion = validarDescripcionPedido();
        const vProducto = validarSelectPedido($idProducto, 'Seleccione un producto.');
        const vColor = validarColoresMultiples();
        const vTalla = validarVariantesMultiples();
        const vServicio = validarSelectPedido($('#idServicio'), 'Seleccione un servicio.');
        const vCantidad = validarCantidadPedido();
        const vManoObra = validarDecimalNoNegativo(
            $('#costoManoObra'),
            'El costo de mano de obra es obligatorio.',
            'Ingrese un monto válido mayor o igual a 0.',
            false
        );
        const vMateriales = validarDecimalNoNegativo(
            $('#costoMateriales'),
            'El costo de materiales es obligatorio.',
            'Ingrese un monto válido mayor o igual a 0.',
            false
        );
        const vDescProd = validarDecimalNoNegativo(
            $('#descuentoProducto'),
            'El descuento del producto no es válido.',
            'Ingrese un descuento válido mayor o igual a 0.',
            false
        );
        const vDescDiv = validarDecimalNoNegativo(
            $('#descuentoDivisa'),
            'El descuento general no es válido.',
            'Ingrese un descuento válido mayor o igual a 0.',
            false
        );
        const vMetodo = validarMetodoServicio();

        const esTodoValido = (
            vCliente &&
            vTipo &&
            vFechaCreacion &&
            vFechaEntrega &&
            vDescripcion &&
            vProducto &&
            vColor &&
            vTalla &&
            vServicio &&
            vCantidad &&
            vManoObra &&
            vMateriales &&
            vDescProd &&
            vDescDiv &&
            vMetodo &&
            $form[0].checkValidity()
        );

        if (!esTodoValido) {
            await errorAlert('Formulario incompleto', 'Revise los campos marcados en rojo antes de continuar.');
            return false;
        }

        return true;
    }

    async function enviarFormulario() {
        if (!(await validarFormulario())) return;

        const $boton = $('#btnGuardarPedido');
        const textoOriginal = $boton.html();

        $boton.prop('disabled', true).text('Procesando...');

        const accion = $('#accionPedido').val();
        if (accion === 'guardar') {
            $estadoPedido.prop('disabled', false).val('pendiente');
        }

        try {
            const formData = new FormData($form[0]);
            formData.append('colores_seleccionados', JSON.stringify(coloresSeleccionados));
            formData.append('variantes_seleccionadas', JSON.stringify(variantesSeleccionadas));
            formData.append('materiales_seleccionados', JSON.stringify(materialesSeleccionados));

            const resultado = await $.ajax({
                url: `${BASE_URL}&accion=${accion}`,
                type: 'POST',
                data: formData,
                processData: false,
                contentType: false,
                dataType: 'json'
            });

            if (!resultado.success) throw new Error(resultado.message || 'No se pudo guardar el pedido.');

            await successAlert('Operación exitosa', resultado.message);
            modalPedido.hide();
            limpiarFormulario();
            tablaPedidos.ajax.reload(null, false);
        } catch (error) {
            await errorAlert('Error', error.message || 'Error de comunicación con el servidor.');
        } finally {
            $boton.prop('disabled', false).html(textoOriginal);
            if ($('#accionPedido').val() === 'guardar') {
                $estadoPedido.prop('disabled', true);
            }
        }
    }

    async function editarPedido(idPedido) {
        try {
            const resultado = await $.ajax({
                url: `${BASE_URL}&accion=obtener`,
                type: 'GET',
                data: { id: idPedido },
                dataType: 'json'
            });

            if (!resultado.success) throw new Error(resultado.message || 'No se pudo obtener el pedido.');

            bloqueandoValidacion = true;
            $form.find('input, select, textarea').each(function () {
                limpiarEstadoPedido($(this));
            });
            limpiarSeleccionMateriales();

            const pedido = resultado.data;
            const detalle = pedido.detalle || {};

            $('#accionPedido').val('editar');
            $('#idPedido').val(pedido.id_pedido);
            $('#idTipoPedido').val(pedido.id_tipo_pedido);
            $('#fechaCreacion').val(pedido.fecha_creacion);
            $('#fechaEntrega').val(pedido.fecha_entrega || '');
            $('#descripcion').val(pedido.descripcion || '');
            $('#descuentoDivisa').val(pedido.descuento_divisa || 0);

            if ($idCliente.length) {
                $idCliente.val(pedido.id_cliente || '').trigger('change');
            }

            silenciarCambioProducto = true;
            $idProducto.val(detalle.id_producto || '').trigger('change');
            silenciarCambioProducto = false;

            const listaVariantesEdicion = Array.isArray(pedido.variantes) && pedido.variantes.length
                ? pedido.variantes
                : (Array.isArray(pedido.detalles) && pedido.detalles.length
                    ? pedido.detalles
                    : (detalle.id_producto_caracteristica ? [{
                        id_producto_caracteristica: detalle.id_producto_caracteristica,
                        color: detalle.color,
                        talla: detalle.talla,
                        cantidad: detalle.cantidad || 1
                    }] : []));

            const coloresEdicion = Array.from(new Set([
                ...(Array.isArray(pedido.colores) ? pedido.colores : []),
                ...listaVariantesEdicion.map(v => v.color).filter(Boolean),
                ...(detalle.color ? [detalle.color] : [])
            ]));

            await cargarColores(detalle.id_producto || '', coloresEdicion, listaVariantesEdicion);

            $('#idServicio').val(detalle.id_servicio || '');
            $('#cantidad').val(detalle.cantidad || 1);
            $('#costoManoObra').val(detalle.costo_mano_de_obra || 0);
            $('#costoMateriales').val(detalle.costo_materiales || 0);
            $('#descuentoProducto').val(detalle.descuento_producto || 0);
            $('#metodoServicio').val(detalle.metodo_servicio || '');

            const estadoActual = String(pedido.estado_pedido || 'pendiente').toLowerCase().trim();
            const permitirInhabilitado = verInhabilitados || estadoActual === 'inhabilitado';

            let opcionesEstadoHtml = `
                <option value="pendiente">Pendiente</option>
                <option value="en proceso">En proceso</option>
                <option value="realizado">Realizado</option>
                <option value="entregado">Entregado</option>
            `;
            if (permitirInhabilitado) {
                opcionesEstadoHtml += `<option value="inhabilitado">Inhabilitado</option>`;
            }

            $estadoPedido.prop('disabled', false).html(opcionesEstadoHtml);
            if (!permitirInhabilitado && estadoActual === 'inhabilitado') {
                $estadoPedido.val('pendiente');
            } else {
                $estadoPedido.val(estadoActual);
            }

            $('#tituloModalPedido').html('<i class="bi bi-pencil-square me-2"></i>Editar Pedido');
            $('#btnGuardarPedido').html('<i class="bi bi-save-fill"></i> Guardar cambios');

            actualizarTotal();
            bloqueandoValidacion = false;
            modalPedido.show();
        } catch (error) {
            bloqueandoValidacion = false;
            await errorAlert('Error', error.message || 'No se pudo conectar con el servidor.');
        }
    }

    async function detallePedido(idPedido) {
        try {
            const resultado = await $.ajax({
                url: `${BASE_URL}&accion=obtener`,
                type: 'GET',
                data: { id: idPedido },
                dataType: 'json'
            });

            if (!resultado.success) throw new Error(resultado.message || 'No se pudo obtener el detalle.');

            const pedido = resultado.data;
            const detalle = pedido.detalle || {};
            const listaVariantes = Array.isArray(pedido.variantes) && pedido.variantes.length
                ? pedido.variantes
                : (Array.isArray(pedido.detalles) ? pedido.detalles : []);

            const coloresTexto = listaVariantes.length
                ? Array.from(new Set(listaVariantes.map(v => v.color).filter(Boolean))).join(', ')
                : (detalle.color || '-');

            const tallasTexto = listaVariantes.length
                ? listaVariantes.map(v => `${v.talla || 'N/A'} (${v.color || '-'} x${v.cantidad || 1})`).join(', ')
                : (detalle.talla || '-');

            $('#detalleIdPedido').text('#' + pedido.id_pedido);
            $('#detalleFechaCreacion').text(pedido.fecha_creacion || '-');
            $('#detalleFechaEntrega').text(pedido.fecha_entrega || '-');
            $('#detalleTipoPedido').text(pedido.nombre_tipo_pedido || '-');
            $('#detalleEstadoPedido').text(pedido.estado_pedido || '-');
            $('#detalleDescripcion').text(pedido.descripcion || 'Sin descripción');
            $('#detalleDescuentoGeneral').text(Number(pedido.descuento_divisa || 0).toFixed(2));

            $('#detalleCliente').text(`${pedido.nombre_razon_social || ''} ${pedido.apellido || ''}`);
            $('#detalleDocumento').text(pedido.numero_de_documento || '-');
            $('#detalleCorreo').text(pedido.correo || '-');
            $('#detalleTelefono').text(pedido.telefono || '-');
            $('#detalleDireccion').text(pedido.direccion || '-');

            $('#detalleProducto').text(detalle.nombre_producto || '-');
            $('#detalleTipoProducto').text(detalle.tipo_de_producto || '-');
            $('#detalleTalla').text(tallasTexto);
            $('#detalleMaterial').text(detalle.detalle_material || '-');
            $('#detalleColor').text(coloresTexto);
            $('#detalleTipoPrenda').text(detalle.tipo_de_prenda || '-');
            $('#detalleServicio').text(detalle.nombre_servicio || '-');
            $('#detalleCantidad').text(detalle.cantidad || '-');
            $('#detalleMetodoServicio').text(detalle.metodo_servicio || '-');
            $('#detalleManoObra').text(Number(detalle.costo_mano_de_obra || 0).toFixed(2));
            $('#detalleCostoMateriales').text(Number(detalle.costo_materiales || 0).toFixed(2));
            $('#detalleDescuentoProducto').text(Number(detalle.descuento_producto || 0).toFixed(2));
            $('#detalleTotal').text(Number(pedido.monto_total || 0).toFixed(2));

            modalDetalle.show();
        } catch (error) {
            await errorAlert('Error', error.message || 'No se pudo conectar con el servidor.');
        }
    }

    async function inhabilitarPedido(idPedido) {
        confirmDeleteAlert(async () => {
            try {
                const formData = new FormData();
                formData.append('accion', 'inhabilitar');
                formData.append('id_pedido', idPedido);

                const resultado = await $.ajax({
                    url: `${BASE_URL}&accion=inhabilitar`,
                    type: 'POST',
                    data: formData,
                    processData: false,
                    contentType: false,
                    dataType: 'json'
                });

                if (!resultado.success) throw new Error(resultado.message || 'No se pudo inhabilitar el pedido.');

                await successAlert('Inhabilitado', resultado.message);
                tablaPedidos.ajax.reload(null, false);
            } catch (error) {
                await errorAlert('Error', error.message || 'Error al procesar la inhabilitación.');
            }
        });
    }

    // ==========================================
    // EVENTOS CON JQUERY
    // ==========================================
    $idProducto.on('change', function () {
        if (silenciarCambioProducto) return;
        cargarColores(this.value);
    });

    $filtroColor.on('change', function () {
        const val = this.value;
        if (val && !coloresSeleccionados.includes(val)) {
            coloresSeleccionados.push(val);
            renderizarChipsColoresMultiples();
            if (!bloqueandoValidacion) {
                validarColoresMultiples();
            }
            cargarTallasMultiples($idProducto.val(), coloresSeleccionados);
        }
    });

    $form.on('submit', function (event) {
        event.preventDefault();
        enviarFormulario();
    });

    $btnNuevoPedido.on('click', function () {
        limpiarFormulario();
        modalPedido.show();
    });

    $btnAlternarEstado.on('click', function () {
        verInhabilitados = !verInhabilitados;
        actualizarVista();
        crearDataTable();
    });

    if ($btnGenerarReporte.length) {
        $btnGenerarReporte.on('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (modalReportePedido) modalReportePedido.show();
        });
    }

    const $chkTodo = $('#reporteTodo');
    if ($chkTodo.length) {
        $chkTodo.on('change', function () {
            const $camposFiltro = $('.campo-filtro');
            const isChecked = this.checked;

            $camposFiltro.each(function () {
                const $el = $(this);
                $el.prop('disabled', isChecked);
                if (isChecked) {
                    $el.val('');
                }
            });
        });
    }

    if ($formReportePedido.length) {
        $formReportePedido.on('submit', function (e) {
            e.preventDefault();
            e.stopPropagation();

            const parametros = new URLSearchParams();
            const elementosForm = $formReportePedido[0].elements;

            for (let el of elementosForm) {
                if (el.name) {
                    if (el.type === 'checkbox' || el.type === 'radio') {
                        if (el.checked) parametros.append(el.name, el.value);
                    } else if (el.tagName === 'SELECT' && el.multiple) {
                        $(el).find('option:selected').each(function () {
                            parametros.append(el.name, this.value);
                        });
                    } else {
                        parametros.append(el.name, el.value);
                    }
                }
            }

            parametros.set('accion', 'generarreportepdf');
            parametros.set('filtro', obtenerFiltro());

            if (tablaPedidos) {
                const datosFiltrados = tablaPedidos.rows({ search: 'applied' }).data().toArray();
                const ids = datosFiltrados.map(pedido => pedido.id_pedido);
                parametros.set('ids_filtrados', JSON.stringify(ids));
            }

            const urlReporte = `${BASE_URL}&${parametros.toString()}`;
            const pestanaReporte = abrirReporteEnPestana(urlReporte);

            if (!pestanaReporte) {
                errorAlert('Ventana bloqueada', 'Permite las ventanas emergentes para abrir el reporte.');
                return;
            }

            if (modalReportePedido) modalReportePedido.hide();
        });
    }

    const $btnCancelarPedido = $modalPedidoElement.find('.btnCancelarPedido');
    if ($btnCancelarPedido.length) {
        $btnCancelarPedido.on('click', function () {
            limpiarFormulario();
        });
    }

    $(document).on('click', '.btnDetallePedido', function () {
        detallePedido($(this).data('id'));
    });

    $(document).on('click', '.btnEditarPedido', function () {
        editarPedido($(this).data('id'));
    });

    $(document).on('click', '.btnInhabilitarPedido', function () {
        inhabilitarPedido($(this).data('id'));
    });

    vincularValidacionesTiempoReal();

    // ==========================================
    // INICIALIZACIÓN GENERAL ASÍNCRONA
    // ==========================================
    (async function init() {
        await cargarCatalogos();
        resetColores();
        resetTallas();
        limpiarFormulario();
        actualizarVista();
        crearDataTable();
    })();
});
