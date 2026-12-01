<?php

namespace Idealo\Models;

use Idealo\Config\Database;
use PDO;
use PDOException;
use Exception;
use Throwable;

class PedidoModel extends Database
{
    private PDO $pdo;

    private int $idPedido = 0;
    private string $fechaCreacion = '';
    private ?string $fechaEntrega = null;
    private int $idCliente = 0;
    private int $idTipoPedido = 0;
    private ?string $descripcion = null;
    private float $descuentoDivisa = 0.0;
    private string $estadoPedido = 'pendiente';
    private float $montoTotal = 0.0;

    private int $idProductoCaracteristica = 0;
    private int $idServicio = 0;
    private int $cantidad = 1;
    private float $costoManoObra = 0.0;
    private float $costoMateriales = 0.0;
    private float $descuentoProducto = 0.0;
    private ?string $metodoServicio = null;

    /** @var array<int, array{id_producto_caracteristica: int, cantidad: int}> */
    private array $variantesNormalizadas = [];

    public function __construct()
    {
        $this->pdo = self::connect();
    }

    /* ==========================================
       CONSULTAS PRINCIPALES DE PEDIDOS
       ========================================== */

    public function listarPedidos(string $filtro = 'activos'): array
    {
        $sql = "
            SELECT
                p.id_pedido,
                p.fecha_creacion,
                p.fecha_entrega,
                p.descripcion,
                p.descuento_divisa,
                p.estado_pedido,
                p.monto_total,
                p.id_cliente,
                p.id_tipo_pedido,
                c.nombre_razon_social,
                c.apellido,
                c.numero_de_documento,
                tp.nombre_tipo_pedido,
                COALESCE(SUM(dp.cantidad), 0) AS cantidad,
                COALESCE(MAX(dp.costo_mano_de_obra), 0) AS costo_mano_de_obra,
                0 AS costo_materiales,
                COALESCE(MAX(dp.descuento_producto), 0) AS descuento_producto,
                MAX(dp.metodo_servicio) AS metodo_servicio,
                MAX(dp.id_producto_caracteristica) AS id_producto_caracteristica,
                MAX(dp.id_servicio) AS id_servicio,
                MAX(pc.id_producto) AS id_producto,
                GROUP_CONCAT(DISTINCT pc.talla ORDER BY pc.talla ASC SEPARATOR ', ') AS talla,
                GROUP_CONCAT(DISTINCT ca.color ORDER BY ca.color ASC SEPARATOR ', ') AS color,
                MAX(ca.detalle_material) AS detalle_material,
                MAX(ca.tipo_de_prenda) AS tipo_de_prenda,
                MAX(pr.nombre_producto) AS nombre_producto,
                MAX(pr.tipo_de_producto) AS tipo_de_producto,
                MAX(s.nombre_servicio) AS nombre_servicio
            FROM pedido p
            INNER JOIN cliente c ON c.id_cliente = p.id_cliente
            INNER JOIN tipo_de_pedido tp ON tp.id_tipo_pedido = p.id_tipo_pedido
            LEFT JOIN detalle_pedido dp ON dp.id_pedido = p.id_pedido
            LEFT JOIN producto_caracteristica pc ON pc.id_producto_caracteristica = dp.id_producto_caracteristica
            LEFT JOIN caracteristica ca ON ca.id_caracteristica = pc.id_caracteristica
            LEFT JOIN producto pr ON pr.id_producto = pc.id_producto
            LEFT JOIN servicio s ON s.id_servicio = dp.id_servicio
        ";

        if ($filtro === 'inhabilitados') {
            $sql .= " WHERE LOWER(p.estado_pedido) = 'inhabilitado'";
        } else {
            $sql .= " WHERE LOWER(p.estado_pedido) <> 'inhabilitado'";
        }

        $sql .= " GROUP BY p.id_pedido ORDER BY p.id_pedido DESC";

        try {
            $stmt = $this->pdo->prepare($sql);
            $stmt->execute();
            return $stmt->fetchAll(PDO::FETCH_ASSOC);
        } catch (PDOException $e) {
            throw new Exception('No se pudieron listar los pedidos: ' . $e->getMessage());
        }
    }

    public function listarPedidosParaReporte(array $filtros): array
    {
        $sql = "
            SELECT
                p.id_pedido,
                p.fecha_creacion,
                p.fecha_entrega,
                p.estado_pedido,
                p.monto_total,
                c.nombre_razon_social,
                c.apellido,
                MAX(pr.nombre_producto) AS nombre_producto,
                COALESCE(SUM(dp.cantidad), 0) AS cantidad,
                MAX(s.nombre_servicio) AS nombre_servicio
            FROM pedido p
            INNER JOIN cliente c ON c.id_cliente = p.id_cliente
            LEFT JOIN detalle_pedido dp ON dp.id_pedido = p.id_pedido
            LEFT JOIN producto_caracteristica pc ON pc.id_producto_caracteristica = dp.id_producto_caracteristica
            LEFT JOIN producto pr ON pr.id_producto = pc.id_producto
            LEFT JOIN servicio s ON s.id_servicio = dp.id_servicio
            WHERE 1=1
        ";

        $parametros = [];

        if (!empty($filtros['ids_filtrados']) && is_array($filtros['ids_filtrados'])) {
            $placeholders = [];
            foreach ($filtros['ids_filtrados'] as $index => $id) {
                $key = ':id_' . $index;
                $placeholders[] = $key;
                $parametros[$key] = (int) $id;
            }
            $sql .= ' AND p.id_pedido IN (' . implode(', ', $placeholders) . ')';
        }

        $esTodo = !empty($filtros['reporte_todo']) && $filtros['reporte_todo'] == '1';

        if (!$esTodo) {
            if (!empty($filtros['fecha_inicio'])) {
                $sql .= ' AND p.fecha_creacion >= :fecha_inicio';
                $parametros[':fecha_inicio'] = $filtros['fecha_inicio'];
            }

            if (!empty($filtros['fecha_fin'])) {
                $sql .= ' AND p.fecha_creacion <= :fecha_fin';
                $parametros[':fecha_fin'] = $filtros['fecha_fin'];
            }

            if (!empty($filtros['id_tipo_pedido']) && is_array($filtros['id_tipo_pedido'])) {
                $placeholdersTp = [];
                foreach ($filtros['id_tipo_pedido'] as $index => $tpId) {
                    if ($tpId !== '' && $tpId !== null) {
                        $key = ':tp_' . $index;
                        $placeholdersTp[] = $key;
                        $parametros[$key] = (int) $tpId;
                    }
                }
                if (!empty($placeholdersTp)) {
                    $sql .= ' AND p.id_tipo_pedido IN (' . implode(', ', $placeholdersTp) . ')';
                }
            }

            if (!empty($filtros['id_servicio']) && is_array($filtros['id_servicio'])) {
                $placeholdersServ = [];
                foreach ($filtros['id_servicio'] as $index => $servId) {
                    if ($servId !== '' && $servId !== null) {
                        $key = ':serv_' . $index;
                        $placeholdersServ[] = $key;
                        $parametros[$key] = (int) $servId;
                    }
                }
                if (!empty($placeholdersServ)) {
                    $sql .= ' AND dp.id_servicio IN (' . implode(', ', $placeholdersServ) . ')';
                }
            }

            if (!empty($filtros['estado']) && is_array($filtros['estado'])) {
                $placeholdersEst = [];
                foreach ($filtros['estado'] as $index => $estVal) {
                    if ($estVal !== '' && $estVal !== null) {
                        $key = ':est_' . $index;
                        $placeholdersEst[] = $key;
                        $parametros[$key] = strtolower((string) $estVal);
                    }
                }
                if (!empty($placeholdersEst)) {
                    $sql .= ' AND LOWER(p.estado_pedido) IN (' . implode(', ', $placeholdersEst) . ')';
                }
            }

            if (isset($filtros['cantidad']) && $filtros['cantidad'] !== '') {
                $sql .= ' AND dp.cantidad = :cantidad';
                $parametros[':cantidad'] = (int) $filtros['cantidad'];
            }

            if (!empty($filtros['operador_monto']) && isset($filtros['monto']) && $filtros['monto'] !== '') {
                $monto = (float) $filtros['monto'];
                if ($filtros['operador_monto'] === 'mayor') {
                    $sql .= ' AND p.monto_total > :monto';
                } elseif ($filtros['operador_monto'] === 'menor') {
                    $sql .= ' AND p.monto_total < :monto';
                } elseif ($filtros['operador_monto'] === 'igual') {
                    $sql .= ' AND p.monto_total = :monto';
                }
                $parametros[':monto'] = $monto;
            }
        }

        $sql .= ' GROUP BY p.id_pedido ORDER BY p.id_pedido DESC';

        try {
            $stmt = $this->pdo->prepare($sql);
            $stmt->execute($parametros);
            return $stmt->fetchAll(PDO::FETCH_ASSOC);
        } catch (PDOException $e) {
            throw new Exception('Error al consultar los registros para el reporte: ' . $e->getMessage());
        }
    }

    public function obtenerPedido(int $idPedido): ?array
    {
        if ($idPedido <= 0) {
            throw new Exception('El identificador del pedido no es válido.');
        }

        try {
            $sqlPedido = "
                SELECT
                    p.id_pedido,
                    p.fecha_creacion,
                    p.fecha_entrega,
                    p.descripcion,
                    p.descuento_divisa,
                    p.estado_pedido,
                    p.monto_total,
                    p.id_cliente,
                    p.id_tipo_pedido,
                    tp.nombre_tipo_pedido,
                    c.nombre_razon_social,
                    c.apellido,
                    c.numero_de_documento,
                    c.correo,
                    c.telefono,
                    c.direccion
                FROM pedido p
                INNER JOIN cliente c ON c.id_cliente = p.id_cliente
                INNER JOIN tipo_de_pedido tp ON tp.id_tipo_pedido = p.id_tipo_pedido
                WHERE p.id_pedido = :id_pedido
                LIMIT 1
            ";
            $stmtPedido = $this->pdo->prepare($sqlPedido);
            $stmtPedido->execute([':id_pedido' => $idPedido]);
            $pedido = $stmtPedido->fetch(PDO::FETCH_ASSOC);

            if (!$pedido) {
                return null;
            }

            $sqlDetalle = "
                SELECT
                    dp.id_detalle_pedido,
                    dp.id_pedido,
                    dp.id_producto_caracteristica,
                    dp.id_servicio,
                    dp.cantidad,
                    dp.costo_mano_de_obra,
                    0 AS costo_materiales,
                    dp.descuento_producto,
                    dp.metodo_servicio,
                    pc.id_producto,
                    pc.talla,
                    ca.detalle_material,
                    ca.color,
                    ca.tipo_de_prenda,
                    pr.nombre_producto,
                    pr.tipo_de_producto,
                    s.nombre_servicio
                FROM detalle_pedido dp
                INNER JOIN producto_caracteristica pc ON pc.id_producto_caracteristica = dp.id_producto_caracteristica
                INNER JOIN caracteristica ca ON ca.id_caracteristica = pc.id_caracteristica
                INNER JOIN producto pr ON pr.id_producto = pc.id_producto
                INNER JOIN servicio s ON s.id_servicio = dp.id_servicio
                WHERE dp.id_pedido = :id_pedido
                ORDER BY dp.id_detalle_pedido ASC
            ";
            $stmtDetalle = $this->pdo->prepare($sqlDetalle);
            $stmtDetalle->execute([':id_pedido' => $idPedido]);
            $detalles = $stmtDetalle->fetchAll(PDO::FETCH_ASSOC);

            $primerDetalle = $detalles[0] ?? [];
            if (!empty($detalles)) {
                $totalUnidades = array_sum(array_map(
                    static fn(array $d): int => (int) ($d['cantidad'] ?? 0),
                    $detalles
                ));
                $primerDetalle['cantidad'] = $totalUnidades;
            }

            $pedido['detalle'] = $primerDetalle;
            $pedido['detalles'] = $detalles;
            $pedido['variantes'] = $detalles;

            return $pedido;
        } catch (PDOException $e) {
            throw new Exception('No se pudo obtener el pedido: ' . $e->getMessage());
        }
    }

    /* ==========================================
       OPERACIONES DE ESCRITURA
       ========================================== */

    public function guardarPedido(array $datos): int
    {
        return $this->ejecutarGuardadoPedido($datos);
    }

    public function editarPedido(array $datos): void
    {
        $this->ejecutarEdicionPedido($datos);
    }

    public function inhabilitarPedido(int $idPedido): void
    {
        if ($idPedido <= 0) {
            throw new Exception('El identificador del pedido no es válido.');
        }

        try {
            $stmt = $this->pdo->prepare(
                "UPDATE pedido SET estado_pedido = 'inhabilitado' WHERE id_pedido = :id_pedido"
            );
            $stmt->execute([':id_pedido' => $idPedido]);

            if ($stmt->rowCount() === 0) {
                throw new Exception('No se encontró el pedido o ya está inhabilitado.');
            }
        } catch (Throwable $e) {
            throw new Exception('No se pudo inhabilitar el pedido: ' . $e->getMessage(), (int) $e->getCode(), $e);
        }
    }

    /* ==========================================
       CATÁLOGOS Y CONSULTAS AUXILIARES
       ========================================== */

    public function obtenerClientes(): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT id_cliente, nombre_razon_social, apellido, numero_de_documento
             FROM cliente
             WHERE LOWER(status_cliente) = 'activo'
             ORDER BY nombre_razon_social ASC"
        );
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function obtenerTiposPedido(): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT id_tipo_pedido, nombre_tipo_pedido
             FROM tipo_de_pedido
             WHERE LOWER(status_tipo_servicio) = 'activo'
             ORDER BY nombre_tipo_pedido ASC"
        );
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function obtenerProductosActivos(): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT id_producto, nombre_producto, tipo_de_producto
             FROM producto
             WHERE LOWER(status_producto) = 'activo'
             ORDER BY nombre_producto ASC"
        );
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function obtenerServicios(): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT id_servicio, nombre_servicio
             FROM servicio
             WHERE LOWER(status_servicio) = 'activo'
             ORDER BY nombre_servicio ASC"
        );
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function obtenerMateriasPrimasActivas(): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT
                id_materia_prima,
                nombre_materia_prima,
                costo_unitario,
                unidad_de_medida,
                stock_actual
             FROM materia_prima
             WHERE LOWER(TRIM(status_materia_prima)) = 'activo'
             ORDER BY nombre_materia_prima ASC"
        );
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function obtenerColoresPorProducto(int $idProducto): array
    {
        if ($idProducto <= 0) {
            return [];
        }

        $sql = "
            SELECT DISTINCT ca.color
            FROM producto_caracteristica pc
            INNER JOIN caracteristica ca ON ca.id_caracteristica = pc.id_caracteristica
            WHERE pc.id_producto = :id_producto
              AND LOWER(pc.status_producto_caracteristica) = 'activo'
              AND LOWER(ca.status_caracteristica) = 'activo'
              AND ca.color IS NOT NULL
              AND ca.color <> ''
            ORDER BY ca.color ASC
        ";
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([':id_producto' => $idProducto]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function obtenerTallasPorProductoYColor(int $idProducto, string $color): array
    {
        if ($idProducto <= 0) {
            return [];
        }

        $sql = "
            SELECT
                pc.id_producto_caracteristica,
                pc.talla,
                ca.color,
                ca.detalle_material,
                ca.tipo_de_prenda
            FROM producto_caracteristica pc
            INNER JOIN caracteristica ca ON ca.id_caracteristica = pc.id_caracteristica
            WHERE pc.id_producto = :id_producto
              AND ca.color = :color
              AND LOWER(pc.status_producto_caracteristica) = 'activo'
              AND LOWER(ca.status_caracteristica) = 'activo'
            ORDER BY pc.talla ASC
        ";
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([
            ':id_producto' => $idProducto,
            ':color' => $color
        ]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    /* ==========================================
       MÉTODOS INTERNOS DE TRANSACCIÓN Y CÁLCULO
       ========================================== */

    private function ejecutarGuardadoPedido(array $datos): int
    {
        $this->asignarDatosPedido($datos);
        $this->validarDatosPedido();

        try {
            $this->pdo->beginTransaction();
            $this->montoTotal = $this->calcularMontoTotal();

            $sqlPedido = "
                INSERT INTO pedido (
                    fecha_creacion,
                    fecha_entrega,
                    id_cliente,
                    id_tipo_pedido,
                    descripcion,
                    descuento_divisa,
                    estado_pedido,
                    monto_total
                ) VALUES (
                    :fecha_creacion,
                    :fecha_entrega,
                    :id_cliente,
                    :id_tipo_pedido,
                    :descripcion,
                    :descuento_divisa,
                    :estado_pedido,
                    :monto_total
                )
            ";
            $stmtPedido = $this->pdo->prepare($sqlPedido);
            $stmtPedido->execute([
                ':fecha_creacion' => $this->fechaCreacion,
                ':fecha_entrega' => $this->fechaEntrega,
                ':id_cliente' => $this->idCliente,
                ':id_tipo_pedido' => $this->idTipoPedido,
                ':descripcion' => $this->descripcion,
                ':descuento_divisa' => $this->descuentoDivisa,
                ':estado_pedido' => $this->estadoPedido,
                ':monto_total' => $this->montoTotal
            ]);

            $this->idPedido = (int) $this->pdo->lastInsertId();
            if ($this->idPedido <= 0) {
                throw new Exception('No se pudo obtener el identificador del pedido.');
            }

            $this->guardarDetallePedido();
            $this->pdo->commit();

            return $this->idPedido;
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    private function ejecutarEdicionPedido(array $datos): void
    {
        $this->asignarDatosPedido($datos);
        if ($this->idPedido <= 0) {
            throw new Exception('El identificador del pedido no es válido.');
        }

        $this->validarDatosPedido();

        try {
            $this->pdo->beginTransaction();
            $this->montoTotal = $this->calcularMontoTotal();

            $sqlPedido = "
                UPDATE pedido
                SET
                    fecha_creacion = :fecha_creacion,
                    fecha_entrega = :fecha_entrega,
                    id_cliente = :id_cliente,
                    id_tipo_pedido = :id_tipo_pedido,
                    descripcion = :descripcion,
                    descuento_divisa = :descuento_divisa,
                    estado_pedido = :estado_pedido,
                    monto_total = :monto_total
                WHERE id_pedido = :id_pedido
            ";
            $stmtPedido = $this->pdo->prepare($sqlPedido);
            $stmtPedido->execute([
                ':fecha_creacion' => $this->fechaCreacion,
                ':fecha_entrega' => $this->fechaEntrega,
                ':id_cliente' => $this->idCliente,
                ':id_tipo_pedido' => $this->idTipoPedido,
                ':descripcion' => $this->descripcion,
                ':descuento_divisa' => $this->descuentoDivisa,
                ':estado_pedido' => $this->estadoPedido,
                ':monto_total' => $this->montoTotal,
                ':id_pedido' => $this->idPedido
            ]);

            $stmtEliminarDetalle = $this->pdo->prepare(
                'DELETE FROM detalle_pedido WHERE id_pedido = :id_pedido'
            );
            $stmtEliminarDetalle->execute([':id_pedido' => $this->idPedido]);

            $this->guardarDetallePedido();
            $this->pdo->commit();
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    private function asignarDatosPedido(array $datos): void
    {
        $pedido = $datos['pedido'] ?? [];
        $detalle = $datos['detalle'] ?? [];
        $variantesEntrada = is_array($datos['variantes'] ?? null) ? $datos['variantes'] : [];

        $this->idPedido = (int) ($datos['id_pedido'] ?? 0);
        $this->fechaCreacion = trim((string) ($pedido['fecha_creacion'] ?? ''));

        $fechaEntrega = trim((string) ($pedido['fecha_entrega'] ?? ''));
        $this->fechaEntrega = $fechaEntrega !== '' ? $fechaEntrega : null;

        $this->idCliente = (int) ($pedido['id_cliente'] ?? 0);
        $this->idTipoPedido = (int) ($pedido['id_tipo_pedido'] ?? 0);

        $descripcion = trim((string) ($pedido['descripcion'] ?? ''));
        $this->descripcion = $descripcion !== '' ? $descripcion : null;

        $this->descuentoDivisa = (float) ($pedido['descuento_divisa'] ?? 0);

        $estado = strtolower(trim((string) ($pedido['estado_pedido'] ?? 'pendiente')));
        $this->estadoPedido = $estado !== '' ? $estado : 'pendiente';

        $this->idProductoCaracteristica = (int) ($detalle['id_producto_caracteristica'] ?? 0);
        $this->idServicio = (int) ($detalle['id_servicio'] ?? 0);
        $this->cantidad = (int) ($detalle['cantidad'] ?? 0);
        $this->costoManoObra = (float) ($detalle['costo_mano_de_obra'] ?? 0);
        $this->costoMateriales = (float) ($detalle['costo_materiales'] ?? 0);
        $this->descuentoProducto = (float) ($detalle['descuento_producto'] ?? 0);

        $metodoServicio = trim((string) ($detalle['metodo_servicio'] ?? ''));
        $this->metodoServicio = $metodoServicio !== '' ? $metodoServicio : null;

        $mapaVariantes = [];
        foreach ($variantesEntrada as $v) {
            if (!is_array($v)) continue;
            $idPc = (int) ($v['id_producto_caracteristica'] ?? 0);
            $cantVar = (int) ($v['cantidad'] ?? 0);
            if ($idPc > 0 && $cantVar > 0) {
                $mapaVariantes[$idPc] = ($mapaVariantes[$idPc] ?? 0) + $cantVar;
            }
        }

        if (!empty($mapaVariantes)) {
            $this->variantesNormalizadas = [];
            foreach ($mapaVariantes as $idPc => $cantVar) {
                $this->variantesNormalizadas[] = [
                    'id_producto_caracteristica' => $idPc,
                    'cantidad' => $cantVar
                ];
            }
            $this->idProductoCaracteristica = $this->variantesNormalizadas[0]['id_producto_caracteristica'];
            $this->cantidad = array_sum(array_column($this->variantesNormalizadas, 'cantidad'));
        } elseif ($this->idProductoCaracteristica > 0) {
            $this->variantesNormalizadas = [[
                'id_producto_caracteristica' => $this->idProductoCaracteristica,
                'cantidad' => max(1, $this->cantidad)
            ]];
        } else {
            $this->variantesNormalizadas = [];
        }

        $this->montoTotal = $this->calcularMontoTotal();
    }

    private function guardarDetallePedido(): void
    {
        $sql = "
            INSERT INTO detalle_pedido (
                id_pedido,
                id_producto_caracteristica,
                id_servicio,
                cantidad,
                costo_mano_de_obra,
                descuento_producto,
                metodo_servicio
            ) VALUES (
                :id_pedido,
                :id_producto_caracteristica,
                :id_servicio,
                :cantidad,
                :costo_mano_de_obra,
                :descuento_producto,
                :metodo_servicio
            )
        ";
        $stmt = $this->pdo->prepare($sql);

        $items = !empty($this->variantesNormalizadas)
            ? $this->variantesNormalizadas
            : [[
                'id_producto_caracteristica' => $this->idProductoCaracteristica,
                'cantidad' => $this->cantidad
            ]];

        foreach ($items as $item) {
            $stmt->execute([
                ':id_pedido' => $this->idPedido,
                ':id_producto_caracteristica' => (int) $item['id_producto_caracteristica'],
                ':id_servicio' => $this->idServicio,
                ':cantidad' => (int) $item['cantidad'],
                ':costo_mano_de_obra' => $this->costoManoObra,
                ':descuento_producto' => $this->descuentoProducto,
                ':metodo_servicio' => $this->metodoServicio
            ]);
        }
    }

    private function calcularMontoTotal(): float
    {
        $total = (($this->costoManoObra + $this->costoMateriales) * $this->cantidad)
            - $this->descuentoProducto
            - $this->descuentoDivisa;

        return max(0, round($total, 2));
    }

    private function validarDatosPedido(): void
    {
        if ($this->fechaCreacion === '') {
            throw new Exception('La fecha de creación es obligatoria.');
        }

        if ($this->fechaEntrega !== null && $this->fechaEntrega < $this->fechaCreacion) {
            throw new Exception('La fecha de entrega no puede ser anterior a la fecha de creación.');
        }

        if ($this->idCliente <= 0) {
            throw new Exception('Debe seleccionar un cliente válido.');
        }

        if ($this->idTipoPedido <= 0) {
            throw new Exception('Debe seleccionar un tipo de pedido válido.');
        }

        $idsAValidar = !empty($this->variantesNormalizadas)
            ? array_column($this->variantesNormalizadas, 'id_producto_caracteristica')
            : [$this->idProductoCaracteristica];

        $idsAValidar = array_values(array_filter(array_map('intval', $idsAValidar), static fn(int $id): bool => $id > 0));

        if (empty($idsAValidar)) {
            throw new Exception('Debe seleccionar una característica del producto.');
        }

        $stmtCheck = $this->pdo->prepare("
            SELECT COUNT(*)
            FROM producto_caracteristica pc
            INNER JOIN caracteristica ca ON ca.id_caracteristica = pc.id_caracteristica
            WHERE pc.id_producto_caracteristica = :id_pc
              AND LOWER(pc.status_producto_caracteristica) = 'activo'
              AND LOWER(ca.status_caracteristica) = 'activo'
        ");

        foreach ($idsAValidar as $idPc) {
            $stmtCheck->execute([':id_pc' => $idPc]);
            if ((int) $stmtCheck->fetchColumn() === 0) {
                throw new Exception('Una de las características o tallas seleccionadas no es válida o está inactiva.');
            }
        }

        if ($this->idServicio <= 0) {
            throw new Exception('Debe seleccionar un servicio válido.');
        }

        if ($this->cantidad <= 0) {
            throw new Exception('La cantidad debe ser mayor que cero.');
        }

        if ($this->descuentoDivisa < 0) {
            throw new Exception('El descuento general no puede ser negativo.');
        }

        if ($this->costoManoObra < 0) {
            throw new Exception('El costo de mano de obra no puede ser negativo.');
        }

        if ($this->costoMateriales < 0) {
            throw new Exception('El costo de materiales no puede ser negativo.');
        }

        if ($this->descuentoProducto < 0) {
            throw new Exception('El descuento del producto no puede ser negativo.');
        }

        $estadosPermitidos = ['pendiente', 'en proceso', 'realizado', 'entregado', 'inhabilitado'];
        if (!in_array($this->estadoPedido, $estadosPermitidos, true)) {
            throw new Exception('El estado del pedido no es válido.');
        }
    }
}
