<!DOCTYPE html>
<html lang="es">

<head>
    <?php include 'src/view/loading-skeleton.php'; ?>
    <link rel="icon" type="image/svg+xml" href="assets/Img/Iconos/Idealo_logo1.svg">
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Idéalo - Gestión de Pedidos</title>

    <link rel="stylesheet" href="assets/libs/css/bootstrap-5.0.2-dist/css/bootstrap.min.css">
    <link rel="stylesheet" href="assets/Img/Iconos/bootstrap-icons.min.css">
    <link rel="stylesheet" href="assets/libs/css/dataTables.bootstrap5.min.css">
    <link rel="stylesheet" href="assets/libs/skeleton-elements/skeleton-elements.css">
    <link rel="stylesheet" href="assets/libs/skeleton-elements/datatable-skeleton.css">
    <link rel="stylesheet" href="assets/libs/css/estilo.css">

</head>

<body>

<!--El Sidebar -->
<?php include 'src/view/sidebar.php'; ?>

<main class="main-content">
    <div class="view-container">
        <header class="page-header">
            <div>
                <h1 id="tituloVista">Gestión de Pedidos</h1>
                <p>Administra los pedidos registrados en el sistema.</p>
            </div>
            <div class="d-flex gap-2 align-items-center">
                <button type="button" id="btnGenerarReporte" class="btn btn-outline-danger px-3 py-2" style="border-radius: var(--radius-md); font-weight: 600;" data-bs-toggle="modal" data-bs-target="#modalReportePedido">
                    <i class="bi bi-file-earmark-pdf-fill me-1"></i> Generar Reporte
                </button>
                <button type="button" id="btnAlternarEstado" class="btn btn-outline-secondary px-3 py-2" style="border-radius: var(--radius-md); font-weight: 600;" data-vista="activos">
                    <i class="bi bi-eye-slash-fill" id="iconoEstado"></i>
                    <span id="txtBotonEstado">Ver inhabilitados</span>
                </button>
                <button type="button" id="btnNuevoPedido" class="btn-idealo-success" data-bs-toggle="modal" data-bs-target="#modalPedido">
                    <i class="bi bi-cart-plus-fill"></i> Registrar Pedido
                </button>
            </div>
        </header>

        <div class="table-container p-3">
            <div class="table-responsive">
                <table class="custom-table" id="tablaPedidos" style="width:100%;">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Fecha</th>
                            <th>Cliente</th>
                            <th>Producto</th>
                            <th>Servicio</th>
                            <th>Cantidad</th>
                            <th>Estado</th>
                            <th>Total</th>
                            <th class="text-center">Acciones</th>
                        </tr>
                    </thead>
                    <tbody></tbody>
                </table>
            </div>
        </div>
    </div>
</main>

<!-- MODAL REGISTRAR / EDITAR -->
<div class="modal fade modal-idealo" id="modalPedido" tabindex="-1" aria-labelledby="tituloModalPedido" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-xl">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title" id="tituloModalPedido">
                    <i class="bi bi-cart-plus-fill me-2"></i>Registrar Pedido
                </h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            </div>
            <form id="formPedido" class="needs-validation" novalidate>
                <input type="hidden" name="tipo_accion" value="pedido">
                <input type="hidden" name="accion" id="accionPedido" value="guardar">
                <input type="hidden" name="id_pedido" id="idPedido" value="">

                <div class="modal-body">
                    <div class="pedido-seccion"><i class="bi bi-receipt"></i> Datos del pedido</div>
                    <div class="row g-3">
                        <div class="col-md-6">
                            <label for="idCliente" class="form-label">Cliente</label>
                            <select name="id_cliente" id="idCliente" class="form-select">
                                <option value="">Cargando clientes...</option>
                            </select>
                        </div>

                        <div class="col-md-6">
                            <label for="idTipoPedido" class="form-label">Tipo de pedido</label>
                            <select name="id_tipo_pedido" id="idTipoPedido" class="form-select" required>
                                <option value="">Cargando tipos...</option>
                            </select>
                            <div class="invalid-feedback">Seleccione un tipo de pedido.</div>
                        </div>

                        <div class="col-md-6">
                            <label for="fechaCreacion" class="form-label">Fecha de creación</label>
                            <input type="date" name="fecha_creacion" id="fechaCreacion" class="form-control" required>
                        </div>

                        <div class="col-md-6">
                            <label for="fechaEntrega" class="form-label">Fecha de entrega</label>
                            <input type="date" name="fecha_entrega" id="fechaEntrega" class="form-control">
                        </div>

                        <div class="col-md-8">
                            <label for="descripcion" class="form-label">Descripción</label>
                            <textarea name="descripcion" id="descripcion" class="form-control" rows="2" maxlength="500" placeholder="Descripción opcional..."></textarea>
                        </div>

                        <div class="col-md-4">
                            <label for="descuentoDivisa" class="form-label">Descuento general</label>
                            <input type="number" name="descuento_divisa" id="descuentoDivisa" class="form-control" min="0" step="0.01" value="0">
                        </div>
                    </div>

                    <div class="pedido-seccion"><i class="bi bi-box-seam-fill"></i> Producto y servicio</div>
                    <div class="row g-3">
                        <div class="col-md-6">
                            <label for="idProducto" class="form-label">Producto</label>
                            <select name="id_producto" id="idProducto" class="form-select">
                                <option value="">Cargando productos...</option>
                            </select>
                        </div>

                        <div class="col-md-3">
                            <label for="filtroColor" class="form-label">Color</label>
                            <select id="filtroColor" class="form-select" disabled>
                                <option value="">Seleccione primero un producto</option>
                            </select>
                        </div>

                        <div class="col-md-3">
                            <label for="idProductoCaracteristica" class="form-label">Talla</label>
                            <select name="id_producto_caracteristica" id="idProductoCaracteristica" class="form-select" disabled>
                                <option value="">Seleccione primero un color</option>
                            </select>
                            <div id="gatilloModalVariantes" class="mt-1">
                                <button type="button" id="btnAbrirModalVariantes" class="btn btn-outline-primary btn-sm w-100 d-flex justify-content-between align-items-center" disabled>
                                    <span id="resumenVariantesTexto">Seleccione primero un color</span>
                                    <i class="bi bi-window-plus ms-2"></i>
                                </button>
                                <div id="resumenVariantesChips" class="d-flex flex-wrap gap-1 mt-2"></div>
                                <div id="inputsOcultosVariantes" class="d-none"></div>
                            </div>
                            <small class="text-muted d-block mt-1">Características activas.</small>
                        </div>

                        <div class="col-md-6">
                            <label for="idServicio" class="form-label">Servicio</label>
                            <select name="id_servicio" id="idServicio" class="form-select" required>
                                <option value="">Cargando servicios...</option>
                            </select>
                            <div class="invalid-feedback">Seleccione un servicio.</div>
                        </div>

                        <div class="col-md-3">
                            <label for="cantidad" class="form-label">Cantidad</label>
                            <input type="number" name="cantidad" id="cantidad" class="form-control" min="1" value="1" required>
                        </div>

                        <div class="col-md-3">
                            <label for="costoManoObra" class="form-label">Mano de obra</label>
                            <input type="number" name="costo_mano_de_obra" id="costoManoObra" class="form-control" min="0" step="0.01" value="0">
                        </div>

                        <div class="col-md-3">
                            <label for="costoMateriales" class="form-label">Materiales</label>
                            <input type="number" name="costo_materiales" id="costoMateriales" class="form-control" min="0" step="0.01" value="0">
                            <div id="selectorMaterialesPedido" class="mt-2 position-relative">
                                <input type="text" id="buscarMateriaPrima" class="form-control form-control-sm" placeholder="Buscar materia prima activa..." autocomplete="off">
                                <div id="listaMateriasPrimas" class="list-group position-absolute w-100 shadow-sm bg-white border" style="max-height: 190px; overflow-y: auto; z-index: 1055; display: none;"></div>
                                <div id="chipsMaterialesSeleccionados" class="d-flex flex-wrap gap-1 mt-2"></div>
                            </div>
                        </div>

                        <div class="col-md-3">
                            <label for="descuentoProducto" class="form-label">Descuento producto</label>
                            <input type="number" name="descuento_producto" id="descuentoProducto" class="form-control" min="0" step="0.01" value="0">
                        </div>

                        <div class="col-md-6">
                            <label for="metodoServicio" class="form-label">Método del servicio</label>
                            <input type="text" name="metodo_servicio" id="metodoServicio" class="form-control" maxlength="100">
                        </div>

                        <div class="col-md-6">
                            <label for="estadoPedido" class="form-label">Estado</label>
                            <select name="estado_pedido" id="estadoPedido" class="form-select" disabled>
                                <option value="pendiente">Pendiente</option>
                                <option value="en proceso">En proceso</option>
                                <option value="realizado">Realizado</option>
                                <option value="entregado">Entregado</option>
                            </select>
                            <small class="text-muted">Los pedidos nuevos se guardan como pendientes.</small>
                        </div>
                    </div>

                    <div class="pedido-total">
                        <span><i class="bi bi-calculator-fill me-2"></i> Total estimado</span>
                        <strong id="totalVisual">0.00</strong>
                    </div>
                </div>

                <div class="modal-footer border-0 pt-0 px-4 pb-4">
                    <button type="button" class="btn btn-light btnCancelarPedido" data-bs-dismiss="modal">Cancelar</button>
                    <button type="submit" class="btn-idealo-success" id="btnGuardarPedido">
                        <i class="bi bi-check-circle-fill"></i> Guardar pedido
                    </button>
                </div>
            </form>
        </div>
    </div>
</div>

<!-- MODAL TALLAS Y CANTIDADES (VARIANTES) -->
<div class="modal fade modal-idealo" id="modalVariantesPedido" tabindex="-1" aria-labelledby="tituloModalVariantes" aria-hidden="true">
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
            <div class="modal-footer border-0 pt-0 px-4 pb-4">
                <button type="button" class="btn btn-primary btn-sm" id="btnConfirmarVariantesModal">
                    <i class="bi bi-check2-circle me-1"></i>Listo
                </button>
            </div>
        </div>
    </div>
</div>

<!-- MODAL DETALLE -->
<div class="modal fade modal-idealo" id="modalDetallePedido" tabindex="-1" aria-labelledby="tituloDetallePedido" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-xl">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title" id="tituloDetallePedido"><i class="bi bi-eye-fill me-2"></i>Detalle del pedido</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            </div>
            <div class="modal-body">
                <div class="row g-3">
                    <div class="col-md-6">
                        <div class="detalle-bloque">
                            <h6 class="text-primary"><i class="bi bi-receipt me-2"></i>Pedido</h6><hr>
                            <p><strong>ID:</strong> <span id="detalleIdPedido">-</span></p>
                            <p><strong>Fecha creación:</strong> <span id="detalleFechaCreacion">-</span></p>
                            <p><strong>Fecha entrega:</strong> <span id="detalleFechaEntrega">-</span></p>
                            <p><strong>Tipo:</strong> <span id="detalleTipoPedido">-</span></p>
                            <p><strong>Estado:</strong> <span id="detalleEstadoPedido">-</span></p>
                            <p><strong>Descripción:</strong> <span id="detalleDescripcion">-</span></p>
                            <p class="mb-0"><strong>Descuento general:</strong> <span id="detalleDescuentoGeneral">-</span></p>
                        </div>
                    </div>
                    <div class="col-md-6">
                        <div class="detalle-bloque">
                            <h6 class="text-success"><i class="bi bi-person-fill me-2"></i>Cliente</h6><hr>
                            <p><strong>Cliente:</strong> <span id="detalleCliente">-</span></p>
                            <p><strong>Documento:</strong> <span id="detalleDocumento">-</span></p>
                            <p><strong>Correo:</strong> <span id="detalleCorreo">-</span></p>
                            <p><strong>Teléfono:</strong> <span id="detalleTelefono">-</span></p>
                            <p class="mb-0"><strong>Dirección:</strong> <span id="detalleDireccion">-</span></p>
                        </div>
                    </div>
                    <div class="col-12">
                        <div class="detalle-bloque">
                            <h6 class="text-warning"><i class="bi bi-box-seam-fill me-2"></i>Producto y servicio</h6><hr>
                            <div class="row g-3">
                                <div class="col-md-4"><strong>Producto</strong><p id="detalleProducto">-</p></div>
                                <div class="col-md-4"><strong>Tipo</strong><p id="detalleTipoProducto">-</p></div>
                                <div class="col-md-4"><strong>Talla</strong><p id="detalleTalla">-</p></div>
                                <div class="col-md-4"><strong>Material</strong><p id="detalleMaterial">-</p></div>
                                <div class="col-md-4"><strong>Color</strong><p id="detalleColor">-</p></div>
                                <div class="col-md-4"><strong>Tipo de prenda</strong><p id="detalleTipoPrenda">-</p></div>
                                <div class="col-md-4"><strong>Servicio</strong><p id="detalleServicio">-</p></div>
                                <div class="col-md-4"><strong>Cantidad</strong><p id="detalleCantidad">-</p></div>
                                <div class="col-md-4"><strong>Método</strong><p id="detalleMetodoServicio">-</p></div>
                                <div class="col-md-4"><strong>Mano de obra</strong><p id="detalleManoObra">-</p></div>
                                <div class="col-md-4"><strong>Materiales</strong><p id="detalleCostoMateriales">-</p></div>
                                <div class="col-md-4"><strong>Descuento</strong><p id="detalleDescuentoProducto">-</p></div>
                            </div>
                        </div>
                    </div>
                    <div class="col-12">
                        <div class="alert alert-success d-flex justify-content-between align-items-center mb-0">
                            <strong>Total del pedido</strong>
                            <strong id="detalleTotal">0.00</strong>
                        </div>
                    </div>
                </div>
            </div>
            <div class="modal-footer border-0 pt-0 px-4 pb-4">
                <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cerrar</button>
            </div>
        </div>
    </div>
</div>

<!-- MODAL FILTROS DE REPORTE PDF -->
<div class="modal fade modal-idealo" id="modalReportePedido" tabindex="-1" aria-labelledby="tituloModalReporte" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title" id="tituloModalReporte">
                    <i class="bi bi-file-earmark-pdf-fill me-2 text-danger"></i> Generar Reporte PDF de Pedidos
                </h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            </div>
            <form id="formReportePedido">
                <div class="modal-body">
                    <div class="form-check mb-3 p-2 bg-light rounded border">
                        <input class="form-check-input" type="checkbox" name="reporte_todo" id="reporteTodo" value="1">
                        <label class="form-check-label fw-bold text-dark" for="reporteTodo">
                            <i class="bi bi-check2-all text-primary me-1"></i> Reportar Todos los registros (Ignorar filtros y reportar todo lo visible)
                        </label>
                    </div>
                    <hr class="text-muted">
                    <p class="text-muted small mb-3">Marque las opciones que desea filtrar. Los campos sin marcar se ignorarán automáticamente.</p>
                    <div class="row g-3">
                        <div class="col-md-6">
                            <label for="reporteFechaInicio" class="form-label small fw-bold">Fecha Inicio</label>
                            <input type="date" name="fecha_inicio" id="reporteFechaInicio" class="form-control form-control-sm campo-filtro">
                        </div>
                        <div class="col-md-6">
                            <label for="reporteFechaFin" class="form-label small fw-bold">Fecha Fin</label>
                            <input type="date" name="fecha_fin" id="reporteFechaFin" class="form-control form-control-sm campo-filtro">
                        </div>
                        <div class="col-md-6">
                            <label class="form-label small fw-bold">Tipos de Pedido</label>
                            <div class="p-2 border rounded bg-white campo-filtro contenedor-chk" id="reporteTiposPedidoContainer" style="max-height: 110px; overflow-y: auto;">
                                <!-- Cargado dinámicamente vía AJAX -->
                            </div>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label small fw-bold">Servicios</label>
                            <div class="p-2 border rounded bg-white campo-filtro contenedor-chk" id="reporteServiciosContainer" style="max-height: 110px; overflow-y: auto;">
                                <!-- Cargado dinámicamente vía AJAX -->
                            </div>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label small fw-bold">Estados del Pedido</label>
                            <div class="p-2 border rounded bg-white campo-filtro contenedor-chk" style="max-height: 110px; overflow-y: auto;">
                                <div class="form-check"><input class="form-check-input chk-filtro" type="checkbox" name="estado[]" value="pendiente" id="est_pendiente"><label class="form-check-label small" for="est_pendiente">Pendiente</label></div>
                                <div class="form-check"><input class="form-check-input chk-filtro" type="checkbox" name="estado[]" value="en proceso" id="est_en_proceso"><label class="form-check-label small" for="est_en_proceso">En proceso</label></div>
                                <div class="form-check"><input class="form-check-input chk-filtro" type="checkbox" name="estado[]" value="realizado" id="est_realizado"><label class="form-check-label small" for="est_realizado">Realizado</label></div>
                                <div class="form-check"><input class="form-check-input chk-filtro" type="checkbox" name="estado[]" value="entregado" id="est_entregado"><label class="form-check-label small" for="est_entregado">Entregado</label></div>
                                <div class="form-check"><input class="form-check-input chk-filtro" type="checkbox" name="estado[]" value="inhabilitado" id="est_inhabilitado"><label class="form-check-label small" for="est_inhabilitado">Inhabilitado</label></div>
                            </div>
                        </div>
                        <div class="col-md-6">
                            <label for="reporteCantidad" class="form-label small fw-bold">Cantidad exacta</label>
                            <input type="number" name="cantidad" id="reporteCantidad" class="form-control form-control-sm campo-filtro" min="1" placeholder="Ej. 2">
                        </div>
                        <div class="col-md-6">
                            <label for="reporteOperadorMonto" class="form-label small fw-bold">Criterio de Monto Total</label>
                            <select name="operador_monto" id="reporteOperadorMonto" class="form-select form-select-sm campo-filtro">
                                <option value="">Sin filtro de monto</option>
                                <option value="mayor">Mayor a (&gt;)</option>
                                <option value="menor">Menor a (&lt;)</option>
                                <option value="igual">Igual a (=)</option>
                            </select>
                        </div>
                        <div class="col-md-6">
                            <label for="reporteMonto" class="form-label small fw-bold">Valor del Monto ($)</label>
                            <input type="number" name="monto" id="reporteMonto" class="form-control form-control-sm campo-filtro" step="0.01" min="0" placeholder="0.00">
                        </div>
                        <input type="hidden" name="ids_filtrados" id="reporteIdsFiltrados" value="">
                    </div>
                </div>
                <div class="modal-footer border-0 pt-0 px-4 pb-4">
                    <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancelar</button>
                    <button type="submit" class="btn btn-danger" id="btnConfirmarGenerarReporte">
                        <i class="bi bi-download me-1"></i> Descargar / Ver PDF
                    </button>
                </div>
            </form>
        </div>
    </div>
</div>

<script src="assets/libs/jquery-4.0.0.min.js"></script>
<script src="assets/libs/css/bootstrap-5.0.2-dist/js/bootstrap.bundle.min.js"></script>
<script src="assets/libs/jquery.dataTables.min.js"></script>
<script src="assets/libs/dataTables.bootstrap5.min.js"></script>
<script src="assets/libs/sweetalert2.all.min.js"></script>

<script type="importmap">
    {
        "imports": {
            "jquery": "./assets/js/helpers/jquery-bridge.js",
            "sweetalert2": "./assets/js/helpers/sweetalert2-bridge.js"
        }
    }
</script>
<script type="module" src="assets/js/pedido.js"></script>

</body>
</html>