"""Menu models mirrored from the recovered v1 dataset.

Prices are integer centavos. The source JSON is the normalised output of the
unmerged `claude/funny-fermi-lmg5xj` branch; see backend/data/README.md.
"""

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    """Accept snake_case in Python and camelCase on the wire."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


class Option(CamelModel):
    id: str
    name: str
    price_delta: int = 0


class OptionGroup(CamelModel):
    id: str
    name: str
    kind: str = "option"
    required: bool = False
    min_select: int = 0
    max_select: int = 1
    default_option_id: str | None = None
    options: list[Option] = Field(default_factory=list)


class Category(CamelModel):
    id: str
    name: str
    image: str | None = None
    sequence: int = 0


class MenuItem(CamelModel):
    id: str
    category_id: str
    name: str
    description: str | None = None
    price: int
    image: str | None = None
    available: bool = True
    sequence: int = 0
    option_group_ids: list[str] = Field(default_factory=list)
    aliases: list[str] = Field(default_factory=list)
    station: str = "counter"
    discount_eligible: bool = True


class Menu(CamelModel):
    version: str
    currency: str = "PHP"
    categories: list[Category] = Field(default_factory=list)
    option_groups: dict[str, OptionGroup] = Field(default_factory=dict)
    items: list[MenuItem] = Field(default_factory=list)
