# -*- coding: utf-8 -*-
"""Helpers de paginacao para o Gestor Orus."""
from flask import request


def get_pagination_params(default_per_page=50, max_per_page=200):
    """Extrai page e per_page da query string."""
    try:
        page = max(1, int(request.args.get("page", 1)))
    except (ValueError, TypeError):
        page = 1
    try:
        per_page = min(max_per_page, max(1, int(request.args.get("per_page", default_per_page))))
    except (ValueError, TypeError):
        per_page = default_per_page
    offset = (page - 1) * per_page
    return page, per_page, offset


def paginated_response(items, total, page, per_page):
    """Retorna resposta paginada padronizada."""
    return {
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "pages": (total + per_page - 1) // per_page if per_page > 0 else 1,
    }
